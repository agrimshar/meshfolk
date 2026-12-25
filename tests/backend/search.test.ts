// search_network without AI: word stems against tags, explicit tags, and the shape of results.
import { beforeAll, describe, expect, it } from 'vitest';
import { createUser, introduce, meet, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let dev: TestUser;
let noor: TestUser;

// Agrim -met- Sam, Agrim -met- Dev. Sam -met- Priya, Sam -met- Noor. Dev -met- Priya.
beforeAll(async () => {
  agrim = await createUser('Agrim', { tags: ['data-engineering'] });
  sam = await createUser('Sam', { tags: ['product-design', 'branding', 'figma'] });
  priya = await createUser('Priya', { tags: ['fundraising', 'angel-investing', 'startups'] });
  dev = await createUser('Dev', { tags: ['backend', 'design-systems'] });
  noor = await createUser('Noor', { tags: ['venture-capital', 'fundraising'] });
  await meet(sam, agrim);
  await meet(dev, agrim);
  await meet(priya, sam);
  await meet(noor, sam);
  await meet(priya, dev);
});

describe('keyword matching', () => {
  it('matches word stems inside hyphenated tags: designer, designing, design', async () => {
    for (const text of ['I need help with design', 'looking for a designer', 'anyone designing apps?']) {
      const result = await agrim.api.searchNetwork({ text });
      const rows = result.direct.map((d) => [d.first_name, d.matched_tags] as const);
      expect([...rows].sort((a, b) => a[0].localeCompare(b[0])), text).toEqual([
        ['Dev', ['design-systems']],
        ['Sam', ['product-design']],
      ]);
    }
  });

  it('counts distinct people per mutual; the same person through two mutuals counts for each', async () => {
    const result = await agrim.api.searchNetwork({ text: 'fundraise' });
    const counts = Object.fromEntries(result.through.map((t) => [t.mutual.first_name, t.count]));
    expect(counts).toEqual({ Sam: 2, Dev: 1 }); // Sam: Priya and Noor; Dev: Priya
    expect(result.tags).toEqual(['fundraising']);
    // Closest first (Dev met Agrim last), whatever the counts.
    expect(result.through.map((t) => t.mutual.first_name)).toEqual(['Dev', 'Sam']);
  });

  it('explicit tags match exactly, alone or with text', async () => {
    const byTag = await agrim.api.searchNetwork({ tags: ['venture-capital'] });
    expect(byTag.through).toEqual([{ mutual: expect.objectContaining({ id: sam.id }), count: 1 }]);
    expect(byTag.tags).toEqual([]); // Only Noor holds it: counted, never named.
    const both = await agrim.api.searchNetwork({ text: 'a seed round', tags: ['angel-investing', 'venture-capital'] });
    expect(Object.fromEntries(both.through.map((t) => [t.mutual.first_name, t.count]))).toEqual({ Sam: 2, Dev: 1 });
    expect(both.tags).toEqual([]);
  });

  it('names a tag of unmet people only when two of them hold it, or a direct contact does', async () => {
    const [me, mutual, second, one, two] = await Promise.all(
      ['Me', 'Mutual', 'Second', 'One', 'Two'].map((name) => createUser(name)));
    await meet(mutual, me);
    await meet(second, me);
    for (const hidden of [one, two]) await meet(hidden, mutual);
    await meet(one, second); // The same person through two connections is still one person.
    const search = () => me.api.searchNetwork({ text: 'pottery' });
    await one.api.updateProfile({ tags: ['pottery'] });
    let found = await search();
    expect(Object.fromEntries(found.through.map((t) => [t.mutual.first_name, t.count]))).toEqual({ Mutual: 1, Second: 1 });
    expect(found.tags).toEqual([]);
    // Two people, each with a word of their own: still nobody's tag to name.
    await two.api.updateProfile({ tags: ['pottery-kilns'] });
    found = await search();
    expect(found.through.find((t) => t.mutual.first_name === 'Mutual')?.count).toBe(2);
    expect(found.tags).toEqual([]);
    await two.api.updateProfile({ tags: ['pottery', 'pottery-kilns'] });
    expect((await search()).tags).toEqual(['pottery']);
    await mutual.api.updateProfile({ tags: ['pottery-kilns'] });
    expect((await search()).tags).toEqual(['pottery', 'pottery-kilns']);
  });

  it('filler words alone match nothing; an empty ask returns empty lists', async () => {
    expect(await agrim.api.searchNetwork({ text: 'I need someone who knows people' })).toEqual({ tags: [], direct: [], through: [] });
    expect(await agrim.api.searchNetwork({ text: '' })).toEqual({ tags: [], direct: [], through: [] });
    expect(await agrim.api.searchNetwork({})).toEqual({ tags: [], direct: [], through: [] });
  });

  it('never returns me, and never counts people I already know as a second hop', async () => {
    const mine = await sam.api.searchNetwork({ text: 'data engineering' });
    expect(mine.direct.map((d) => d.first_name)).toEqual(['Agrim']);
    expect(mine.through).toEqual([]); // Agrim is direct for Sam, so not counted through anyone
    const self = await agrim.api.searchNetwork({ text: 'data engineering' });
    expect(self).toEqual({ tags: [], direct: [], through: [] });
  });

  it('second hop counts only; no ids, names or tags of hidden people', async () => {
    const result = await agrim.api.searchNetwork({ text: 'angel investing' });
    const json = JSON.stringify(result);
    for (const hidden of [priya, noor]) {
      expect(json).not.toContain(hidden.id);
      expect(json).not.toContain(hidden.name);
    }
    expect(json).not.toContain('startups'); // a hidden person's other tags never leak
  });

  it('introduced contacts are "Already connected" and leave the second hop counts', async () => {
    const lea = await createUser('Lea', { tags: ['fundraising'] });
    await meet(lea, dev);
    await introduce(agrim, dev, lea, ['fundraising']);
    const result = await agrim.api.searchNetwork({ text: 'fundraising' });
    expect(result.direct.map((d) => [d.first_name, d.kind, d.introduced_by_name])).toEqual([['Lea', 'introduced', 'Dev']]);
    expect(Object.fromEntries(result.through.map((t) => [t.mutual.first_name, t.count]))).toEqual({ Sam: 2, Dev: 1 });
  });
});
