// Product rule 9: an introduced contact is a weak tie. It cannot vouch onward, is never a
// second hop path, and becomes a full tie only after an in-person scan.
import { beforeAll, describe, expect, it } from 'vitest';
import { createUser, expectApiError, introduce, meet, type TestUser } from './helpers/world.ts';

describe('weak ties', () => {
  let agrim: TestUser;
  let sam: TestUser;
  let priya: TestUser;
  let dev: TestUser;
  let kai: TestUser;

  // Agrim -met- Sam -met- Priya; Agrim -introduced- Priya.
  // Dev has met Priya. Kai has met Agrim.
  beforeAll(async () => {
    agrim = await createUser('Agrim', { tags: ['data-engineering'] });
    sam = await createUser('Sam', { tags: ['product-design'] });
    priya = await createUser('Priya', { tags: ['fundraising'] });
    dev = await createUser('Dev', { tags: ['backend'] });
    kai = await createUser('Kai', { tags: ['mobile'] });
    await meet(sam, agrim);
    await meet(priya, sam);
    await meet(dev, priya);
    await meet(kai, agrim);
    await introduce(agrim, sam, priya, ['fundraising']);
  });

  it('an introduced contact cannot be asked to vouch, in either direction', async () => {
    await expectApiError(priya.api.createIntroRequest({ mutual_id: agrim.id, message: 'Know anyone in mobile?' }), 'not_allowed');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: priya.id, message: 'Know anyone in backend?' }), 'not_allowed');
  });

  it('an introduced contact cannot be vouched for by the person they were introduced to', async () => {
    // Kai asks Agrim; Agrim may not pass Kai on to Priya, his weak tie.
    const id = await kai.api.createIntroRequest({ mutual_id: agrim.id, message: 'Anyone for fundraising?', tags: ['fundraising'] });
    expect((await agrim.api.getVouchCandidates(id)).map((c) => c.id)).not.toContain(priya.id);
    await expectApiError(agrim.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'x' }] }), 'not_allowed');
  });

  it('never a second hop path: not through the weak tie, not to the weak tie\'s contacts', async () => {
    // Kai -met- Agrim -introduced- Priya: Priya is not reachable for Kai through Agrim.
    expect((await kai.api.searchNetwork({ text: 'fundraising' })).through).toEqual([]);
    // Agrim -introduced- Priya -met- Dev: Dev is not reachable for Agrim through Priya.
    expect((await agrim.api.searchNetwork({ text: 'backend' })).through).toEqual([]);
    // Dev -met- Priya -introduced- Agrim: Agrim is not reachable for Dev through Priya.
    expect((await dev.api.searchNetwork({ text: 'data engineering' })).through).toEqual([]);
  });

  it('appears under "Already connected" (can be messaged), never as a petal, never with a sentence', async () => {
    const search = await agrim.api.searchNetwork({ text: 'fundraising' });
    expect(search.direct).toEqual([
      expect.objectContaining({ id: priya.id, kind: 'introduced', introduced_by_name: 'Sam' }),
    ]);
    expect(search.through).toEqual([]); // Sam's only matching contact is already Agrim's
    const network = await agrim.api.getNetwork();
    expect(network.find((c) => c.id === priya.id)).toMatchObject({ kind: 'introduced', closeness_rank: null });
    const chat = await agrim.api.openDirectChat(priya.id);
    expect(chat).toBeTruthy();
  });

  it('a scan in person upgrades the tie to met: the sentence shows and it can vouch', async () => {
    const connected = await (async () => {
      const { token } = await priya.api.createQrToken();
      return agrim.api.redeemQrToken(token);
    })();
    expect(connected.outcome).toBe('upgraded');
    expect(connected.contact.bio).toBeNull(); // Priya never wrote one in this test
    const profile = await agrim.api.getProfile(priya.id);
    expect(profile).toMatchObject({ kind: 'met', introduced_by_name: null, intro_conversation_id: null });
    expect((await agrim.api.getNetwork()).find((c) => c.id === priya.id)?.closeness_rank).not.toBeNull();
    // Now Agrim can ask Priya, and Priya's contacts count for Agrim.
    await agrim.api.createIntroRequest({ mutual_id: priya.id, message: 'Know anyone in backend?' });
    expect((await agrim.api.searchNetwork({ text: 'backend' })).through).toEqual([
      { mutual: expect.objectContaining({ id: priya.id }), count: 1 },
    ]);
  });
});
