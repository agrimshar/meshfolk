// The four limits on asking (fixes F24) and get_ask_status. Agrim is made with askLimits: true;
// every other test user skips the limits (helpers/world.ts). Each limit answers with its own
// code and is about Agrim's own asks only. A mutual out of reach is not_allowed before the limits on
// all asks; while Agrim's own ask to them reads waiting, or in the 12 hours after it, he reads just that.
import { beforeEach, describe, expect, it } from 'vitest';
import { createUser, expectApiError, meet, sql, sqlNoTriggers, uuid, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let mutuals: TestUser[];
let stranger: TestUser;

beforeEach(async () => {
  agrim = await createUser('Agrim', { askLimits: true });
  stranger = await createUser('Stranger');
  mutuals = [];
  for (const name of ['Sam', 'Priya', 'Dev', 'Kai', 'Leo', 'Noa']) {
    const m = await createUser(name);
    await meet(m, agrim);
    mutuals.push(m);
  }
});

function ask(mutual: TestUser, tags: string[] = ['fundraising']) {
  return agrim.api.createIntroRequest({ mutual_id: mutual.id, message: 'Who would you introduce me to?', tags });
}

/** Move Agrim's requests back in time by `hours` (cooldown and daily tests). */
async function age(ids: string[], hours: number) {
  await sqlNoTriggers(
    `update public.intro_requests set created_at = created_at - $2::float8 * interval '1 hour' where id = any($1::uuid[])`,
    [ids, hours],
  );
}

describe('ask_open', () => {
  it('one open request per mutual; the same ask again returns it', async () => {
    const [sam] = mutuals;
    const id = await ask(sam);
    expect(await ask(sam)).toBe(id);
    await expectApiError(ask(sam, ['startups']), 'ask_open');
  });
});

describe('ask_cooldown', () => {
  it('12 hours after my last request to them, once it no longer waits', async () => {
    const [sam, priya] = mutuals;
    const cancelled = await ask(sam);
    await agrim.api.cancelIntroRequest(cancelled);
    await expectApiError(ask(sam), 'ask_cooldown');

    const passed = await ask(priya);
    await priya.api.passOnRequest(passed);
    // A pass is not told: it still counts as open to me.
    await expectApiError(ask(priya, ['startups']), 'ask_open');

    await age([cancelled], 11.9);
    await expectApiError(ask(sam), 'ask_cooldown');
    await age([cancelled], 0.2);
    expect(await ask(sam)).not.toBe(cancelled);
  });
});

describe('ask_open_limit', () => {
  it('5 open requests; a cancel or the 7 days ending frees a place', async () => {
    const ids = [];
    for (const m of mutuals.slice(0, 5)) ids.push(await ask(m));
    const noa = mutuals[5];
    await expectApiError(ask(noa), 'ask_open_limit');

    await agrim.api.cancelIntroRequest(ids[0]);
    const sixth = await ask(noa);
    await expectApiError(
      agrim.api.createIntroRequest({ mutual_id: mutuals[0].id, message: 'again', tags: ['startups'] }),
      'ask_cooldown',
    );

    await agrim.api.cancelIntroRequest(sixth);
    await age([ids[1]], 7 * 24 + 1);
    expect((await agrim.api.getAskStatus()).open_count).toBe(3);
  });

  it("a request that reads Waiting only to me (my own block of the person picked) still counts", async () => {
    const [sam] = mutuals;
    const target = await createUser('Tia');
    await meet(target, sam);
    const id = await ask(sam);
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: target.id, note: 'Tia, meet Agrim.' }] });
    const before = await agrim.api.getAskStatus();
    await agrim.api.blockUser(target.id);
    expect(await agrim.api.getAskStatus()).toEqual(before);
    await expectApiError(ask(sam, ['startups']), 'ask_open');
  });
});

describe('ask_daily_limit', () => {
  it('10 requests in 24 hours, cancelled ones included', async () => {
    const first = [];
    for (const m of mutuals.slice(0, 5)) first.push(await ask(m));
    for (const id of first) await agrim.api.cancelIntroRequest(id);
    await age(first, 13);
    const second = [];
    for (const m of mutuals.slice(0, 5)) second.push(await ask(m, ['startups']));
    for (const id of second) await agrim.api.cancelIntroRequest(id);

    await expectApiError(ask(mutuals[5]), 'ask_daily_limit');
    const status = await agrim.api.getAskStatus();
    expect(status).toMatchObject({ open_count: 0, open_limit: 5, daily_count: 10, daily_limit: 10 });
    // Free again 24 hours after the oldest of the ten.
    const [{ oldest }] = await sql<{ oldest: Date }>(
      'select min(created_at) as oldest from public.intro_requests where id = any($1::uuid[])',
      [first],
    );
    expect(new Date(status.daily_free_at!).getTime()).toBe(oldest.getTime() + 24 * 3600 * 1000);

    await age([first[0]], 11.5);
    await ask(mutuals[5]);
  });
});

describe('get_ask_status', () => {
  it('draws "Asked" and "Ask again at" for my own requests only', async () => {
    const [sam, priya, dev] = mutuals;
    expect(await agrim.api.getAskStatus()).toEqual({
      open_count: 0,
      open_limit: 5,
      daily_count: 0,
      daily_limit: 10,
      daily_free_at: null,
      mutuals: [],
    });

    const open = await ask(sam);
    const cancelled = await ask(priya);
    await agrim.api.cancelIntroRequest(cancelled);
    const [{ at }] = await sql<{ at: Date }>('select created_at as at from public.intro_requests where id = $1', [cancelled]);

    const status = await agrim.api.getAskStatus();
    expect(status).toMatchObject({ open_count: 1, daily_count: 2, daily_free_at: null });
    const byMutual = new Map(status.mutuals.map((m) => [m.mutual_id, m]));
    expect(byMutual.get(sam.id)?.open_request_id).toBe(open);
    expect(byMutual.get(priya.id)?.open_request_id).toBeNull();
    expect(new Date(byMutual.get(priya.id)!.cooldown_until!).getTime()).toBe(at.getTime() + 12 * 3600 * 1000);
    expect(byMutual.has(dev.id)).toBe(false);

    // Someone asking Agrim changes nothing in Agrim's own status.
    await dev.api.createIntroRequest({ mutual_id: agrim.id, message: 'Anyone?', tags: [] });
    expect(await agrim.api.getAskStatus()).toEqual(status);
  });
});

describe('the limits never speak for the mutual', () => {
  it('a mutual out of reach is not_allowed before any limit, even at the limits', async () => {
    for (const m of mutuals.slice(0, 5)) await ask(m);
    await expectApiError(ask(stranger), 'not_allowed');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: uuid(), message: 'hi' }), 'not_allowed');
    await mutuals[5].api.blockUser(agrim.id);
    await expectApiError(ask(mutuals[5]), 'not_allowed');
  });

  it('an ask that reads waiting answers for itself: the removal that ended it does not show', async () => {
    const [sam] = mutuals;
    const id = await ask(sam);
    await sam.api.removeConnection(agrim.id, false);
    expect(await ask(sam)).toBe(id);
    await expectApiError(ask(sam, ['startups']), 'ask_open');
    await age([id], 7 * 24 + 1);
    await expectApiError(ask(sam, ['startups']), 'not_allowed');
  });
});
