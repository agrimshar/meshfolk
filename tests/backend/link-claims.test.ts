// Links: /c/<token> uses the code up and becomes a claim (claim_qr_token), the person asks with
// it (ask_to_connect), and the code's owner answers (get_link_asks, answer_link_ask). The asker
// follows it with my_link_ask. supabase/migrations/20261224000200_connect_safety.sql.
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConnectedContact, RedeemOutcome } from '../../src/lib/api.types.ts';
import { createUser, expectApiError, introduce, meet, signedOut, sql, uuid, type TestUser } from './helpers/world.ts';

type Caller = Pick<TestUser, 'client'>;
type Claim = { claim: string; expires_at: string };
type Asked = { status: 'asked' } | { status: 'already'; contact: ConnectedContact };
type LinkAsk = { id: string; first_name: string; avatar: number; asked_at: string };
type Answer = { outcome: RedeemOutcome; contact: ConnectedContact } | { outcome: 'closed' };
type MyAsk =
  | { status: 'asked'; asked_at: string; closes_at: string }
  | { status: 'connected'; asked_at: string; contact: ConnectedContact }
  | { status: 'closed'; asked_at: string }
  | null;

async function rpc<T>(who: Caller, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await who.client.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
}
const claimToken = (who: Caller, token: string) => rpc<Claim>(who, 'claim_qr_token', { p_token: token });
const ask = (who: Caller, claim: string) => rpc<Asked>(who, 'ask_to_connect', { p_claim: claim });
const asksFor = (who: Caller) => rpc<LinkAsk[]>(who, 'get_link_asks');
const answer = (who: Caller, id: string, accept: boolean) =>
  rpc<Answer>(who, 'answer_link_ask', { p_id: id, p_accept: accept });
const myAsk = (who: Caller) => rpc<MyAsk>(who, 'my_link_ask');

let agrim: TestUser;
let sam: TestUser;
let anon: Caller;

beforeEach(async () => {
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['product-design'] });
  anon = signedOut();
});

/** `owner` shows a code; a signed-out phone opens it as a link. */
async function claimOf(owner: TestUser): Promise<string> {
  const { token } = await owner.api.createQrToken();
  return (await claimToken(anon, token)).claim;
}

/** `asker` opens a link of `owner` and asks. Returns the claim. */
async function askThroughLink(asker: TestUser, owner: TestUser): Promise<string> {
  const claim = await claimOf(owner);
  expect(await ask(asker, claim)).toEqual({ status: 'asked' });
  return claim;
}

async function kinds(user: TestUser, after = '-infinity') {
  return sql<{ kind: string; actor_id: string | null; request_id: string | null; conversation_id: string | null }>(
    'select kind, actor_id, request_id, conversation_id from public.notifications where user_id = $1 and created_at > $2 order by id',
    [user.id, after],
  );
}

/** Now, for the database. The ids of two people cannot be compared, the times can. */
async function lastNotification(): Promise<string> {
  const [row] = await sql<{ last: string }>('select clock_timestamp()::text as last');
  return row!.last;
}

async function pair(a: TestUser, b: TestUser) {
  return sql<{ kind: string }>(
    `select kind from public.connections
      where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid))`,
    [a.id, b.id],
  );
}

/** Move the asks of one person back in time. */
async function ageAsks(asker: TestUser, by: string) {
  await sql(
    `update public.link_claims set created_at = created_at - $2::interval, expires_at = expires_at - $2::interval,
            asked_at = asked_at - $2::interval where asked_by = $1`,
    [asker.id, by],
  );
}

const NOTHING = { actor_id: null, request_id: null, conversation_id: null };
const CARD_FIELDS = ['avatar', 'bio', 'connected_at', 'first_name', 'id', 'tags', 'wears'];

describe('claim_qr_token', () => {
  it('signed out: uses the code up, returns a claim for 30 minutes and nothing about the owner', async () => {
    const { token } = await agrim.api.createQrToken();
    const result = await claimToken(anon, token);
    expect(Object.keys(result).sort()).toEqual(['claim', 'expires_at']);
    expect(result.claim).toMatch(/^[0-9a-f]{64}$/);
    const minutes = (new Date(result.expires_at).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30.1);

    // Only the hash is stored.
    const rows = await sql<{ claim_hash: string; state: string }>(
      'select claim_hash, state from public.link_claims where owner_id = $1', [agrim.id]);
    expect(rows).toEqual([{ claim_hash: createHash('sha256').update(result.claim).digest('hex'), state: 'held' }]);

    // The code is gone, for a link and for the scanner; nobody is connected yet.
    await expect(claimToken(anon, token)).rejects.toThrow(/^not_allowed$/);
    await expectApiError(sam.api.redeemQrToken(token), 'not_allowed');
    expect(await sql('select user_a from public.connections where user_a = $1', [agrim.id])).toEqual([]);

    // The owner's screen is told to fetch a new code, not who it was.
    expect(await kinds(agrim)).toEqual([{ kind: 'code_held', ...NOTHING }]);
  });

  it('two phones opening one code at the same moment: one gets it', async () => {
    const { token } = await agrim.api.createQrToken();
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => claimToken(signedOut(), token)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await kinds(agrim)).toHaveLength(1);
  });

  it('works signed in too, also before onboarding is finished', async () => {
    const newcomer = await createUser('Noor', { onboard: false });
    const { token } = await agrim.api.createQrToken();
    const { claim } = await claimToken(newcomer, token);
    await expect(ask(newcomer, claim)).rejects.toThrow(/^needs_profile$/);
    await newcomer.api.updateProfile({ first_name: 'Noor' });
    expect(await ask(newcomer, claim)).toEqual({ status: 'asked' });
  });

  it('my own code, a dead code and nonsense: the one not_allowed', async () => {
    const own = await agrim.api.createQrToken();
    await expect(claimToken(agrim, own.token)).rejects.toThrow(/^not_allowed$/);

    const old = await sam.api.createQrToken();
    await sql(
      `update public.qr_tokens set created_at = now() - interval '4 minutes', expires_at = now() - interval '3 minutes'
        where user_id = $1`, [sam.id]);
    await expect(claimToken(anon, old.token)).rejects.toThrow(/^not_allowed$/);

    const zara = await createUser('Zara');
    const code = await zara.api.createQrToken();
    await expect(claimToken(zara, code.token)).rejects.toThrow(/^not_allowed$/);
    for (const bad of ['', 'x', 'A'.repeat(43), 'x'.repeat(5000), null]) {
      await expect(rpc(anon, 'claim_qr_token', { p_token: bad })).rejects.toThrow(/^not_allowed$/);
    }
    // None of them used a code up or told anyone: her code still works.
    expect(await kinds(zara)).toEqual([]);
    expect((await claimToken(anon, code.token)).claim).toMatch(/^[0-9a-f]{64}$/);
  });

  it('a block, whoever made it, is not told: the same claim as for anybody', async () => {
    const zara = await createUser('Zara');
    await zara.api.blockUser(sam.id);
    await agrim.api.blockUser(zara.id);
    for (const caller of [sam, agrim]) {
      const { token } = await zara.api.createQrToken();
      const { claim } = await claimToken(caller, token);
      expect(await ask(caller, claim)).toEqual({ status: 'asked' });
    }
    expect(await asksFor(zara)).toEqual([]);
    expect(await kinds(zara)).toEqual([{ kind: 'code_held', ...NOTHING }, { kind: 'code_held', ...NOTHING }]);
  });

  it('cleans up: claims nobody used and asks older than 7 days are deleted', async () => {
    await claimOf(agrim);
    await askThroughLink(sam, agrim);
    await sql(
      `update public.link_claims set created_at = created_at - interval '31 minutes', expires_at = expires_at - interval '31 minutes'
        where owner_id = $1 and state = 'held'`, [agrim.id]);
    await ageAsks(sam, '8 days');
    await claimOf(sam);
    expect(await sql('select id from public.link_claims where owner_id = $1', [agrim.id])).toEqual([]);
  });
});

describe('asking and answering', () => {
  it('a newcomer who signs up 25 minutes later asks, the owner says yes, both are connected', async () => {
    const claim = await claimOf(agrim);
    await sql(
      `update public.link_claims set created_at = created_at - interval '25 minutes', expires_at = expires_at - interval '25 minutes'
        where owner_id = $1`, [agrim.id]);
    const noor = await createUser('Noor', { bio: 'Runs a bakery.', tags: ['baking'] });
    const last = await lastNotification();
    expect(await ask(noor, claim)).toEqual({ status: 'asked' });
    expect(await pair(agrim, noor)).toEqual([]);
    expect(await kinds(agrim, last)).toEqual([{ kind: 'link_ask', ...NOTHING }]);

    const mine = await myAsk(noor);
    expect(Object.keys(mine!).sort()).toEqual(['asked_at', 'closes_at', 'status']);
    expect(mine).toMatchObject({ status: 'asked' });
    if (mine?.status !== 'asked') throw new Error('unreachable');
    expect(new Date(mine.closes_at).getTime() - new Date(mine.asked_at).getTime()).toBe(24 * 3600_000);

    // The owner sees a name, a face and what it wears, and not the person's id, sentence or tags.
    const [open, ...rest] = await asksFor(agrim);
    expect(rest).toEqual([]);
    expect(Object.keys(open!).sort()).toEqual(['asked_at', 'avatar', 'first_name', 'id', 'wears']);
    expect(open).toMatchObject({ first_name: 'Noor' });
    expect(open!.id).not.toBe(noor.id);

    const result = await answer(agrim, open!.id, true);
    expect(result).toMatchObject({
      outcome: 'connected', contact: { id: noor.id, first_name: 'Noor', bio: 'Runs a bakery.', tags: ['baking'] },
    });
    if (result.outcome === 'closed') throw new Error('unreachable');
    expect(Object.keys(result).sort()).toEqual(['contact', 'outcome']);
    expect(Object.keys(result.contact).sort()).toEqual(CARD_FIELDS);
    expect(await pair(agrim, noor)).toEqual([{ kind: 'met' }, { kind: 'met' }]);
    expect((await kinds(agrim, last)).slice(1)).toEqual([{ ...NOTHING, kind: 'connected', actor_id: noor.id }]);
    expect(await kinds(noor, last)).toEqual([{ ...NOTHING, kind: 'connected', actor_id: agrim.id }]);

    expect(await asksFor(agrim)).toEqual([]);
    const done = await myAsk(noor);
    expect(done).toMatchObject({ status: 'connected', contact: { id: agrim.id, first_name: 'Agrim', bio: 'Data pipelines.' } });
    expect(Object.keys(done!).sort()).toEqual(['asked_at', 'contact', 'status']);

    // A repeated yes says so and does nothing.
    expect(await answer(agrim, open!.id, true)).toMatchObject({ outcome: 'already', contact: { id: noor.id } });
    await expect(answer(agrim, open!.id, false)).rejects.toThrow(/^not_allowed$/);
    expect(await kinds(noor, last)).toHaveLength(1);
  });

  it('a yes later than a minute after the ask is told to the asker a second time, for their phone', async () => {
    const priya = await createUser('Priya');
    await meet(sam, agrim);
    await meet(priya, sam);
    await introduce(agrim, sam, priya);
    for (const [asker, first] of [[await createUser('Noor'), 'connected'], [priya, 'upgraded']] as const) {
      await askThroughLink(asker, agrim);
      await ageAsks(asker, '61 seconds');
      const last = await lastNotification();
      const [open] = await asksFor(agrim);
      expect(await answer(agrim, open!.id, true)).toMatchObject({ outcome: first });
      await answer(agrim, open!.id, true);
      const by = { ...NOTHING, actor_id: agrim.id };
      expect(await kinds(asker, last)).toEqual([{ ...by, kind: first }, { ...by, kind: 'link_yes' }]);
      expect(await kinds(agrim, last)).toEqual([{ ...NOTHING, actor_id: asker.id, kind: first }]);
    }
    // A no stays unsaid, however late.
    const leo = await createUser('Leo');
    await askThroughLink(leo, agrim);
    await ageAsks(leo, '2 hours');
    await answer(agrim, (await asksFor(agrim))[0]!.id, false);
    expect(await kinds(leo)).toEqual([]);
  });

  it('a claim belongs to the first person who asks with it; their retry tells the owner nothing new', async () => {
    const claim = await askThroughLink(sam, agrim);
    const last = await lastNotification();
    expect(await ask(sam, claim)).toEqual({ status: 'asked' });
    expect(await kinds(agrim, last)).toEqual([]);
    const leo = await createUser('Leo');
    await expect(ask(leo, claim)).rejects.toThrow(/^not_allowed$/);
    expect((await asksFor(agrim)).map((a) => a.first_name)).toEqual(['Sam']);
    expect(await myAsk(leo)).toBeNull();
  });

  it('two people asking with one claim at the same moment: one gets it', async () => {
    const claim = await claimOf(agrim);
    const leo = await createUser('Leo');
    const results = await Promise.allSettled([ask(sam, claim), ask(leo, claim), ask(sam, claim), ask(leo, claim)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2); // the winner and their retry
    expect(await asksFor(agrim)).toHaveLength(1);
    expect((await kinds(agrim)).filter((n) => n.kind === 'link_ask')).toHaveLength(1);
  });

  it('a run-out claim, my own claim and nonsense: not_allowed, and my own is not used up', async () => {
    const claim = await claimOf(agrim);
    await expect(ask(agrim, claim)).rejects.toThrow(/^not_allowed$/);
    for (const bad of ['', 'f'.repeat(64), claim.toUpperCase() + 'x', 'z'.repeat(5000), null]) {
      await expect(rpc(sam, 'ask_to_connect', { p_claim: bad })).rejects.toThrow(/^not_allowed$/);
    }
    await sql(
      `update public.link_claims set created_at = created_at - interval '31 minutes', expires_at = expires_at - interval '31 minutes'
        where owner_id = $1`, [agrim.id]);
    await expect(ask(sam, claim)).rejects.toThrow(/^not_allowed$/);
    expect(await asksFor(agrim)).toEqual([]);
  });

  it('already connected both ways: says so, asks nobody', async () => {
    await meet(agrim, sam);
    const claim = await claimOf(agrim);
    const last = await lastNotification();
    const result = await ask(sam, claim);
    expect(result).toMatchObject({ status: 'already', contact: { id: agrim.id, first_name: 'Agrim' } });
    if (result.status !== 'already') throw new Error('unreachable');
    expect(Object.keys(result.contact).sort()).toEqual(CARD_FIELDS);
    expect(await ask(sam, claim)).toEqual(result);
    expect(await asksFor(agrim)).toEqual([]);
    expect(await kinds(agrim, last)).toEqual([]);
    expect(await myAsk(sam)).toBeNull();
  });

  it('introduced and one-way removed pairs still ask; a yes upgrades or reconnects them', async () => {
    const priya = await createUser('Priya');
    await meet(sam, agrim);
    await meet(priya, sam);
    await introduce(agrim, sam, priya);
    await askThroughLink(agrim, priya);
    expect(await answer(priya, (await asksFor(priya))[0]!.id, true)).toMatchObject({ outcome: 'upgraded', contact: { id: agrim.id } });
    expect(await pair(agrim, priya)).toEqual([{ kind: 'met' }, { kind: 'met' }]);

    await sam.api.removeConnection(agrim.id, false);
    await askThroughLink(agrim, sam);
    expect(await myAsk(agrim)).toMatchObject({ status: 'asked' });
    expect(await answer(sam, (await asksFor(sam))[0]!.id, true)).toMatchObject({ outcome: 'reconnected' });
    expect(await pair(agrim, sam)).toEqual([{ kind: 'met' }, { kind: 'met' }]);
  });

  it('asks are listed newest first, one per person, at most 20, only to the owner', async () => {
    await askThroughLink(sam, agrim);
    const leo = await createUser('Leo');
    await askThroughLink(leo, agrim);
    await askThroughLink(sam, agrim); // Sam again, with a newer code
    expect((await asksFor(agrim)).map((a) => a.first_name)).toEqual(['Sam', 'Leo']);
    expect(await asksFor(sam)).toEqual([]);

    // More than the list holds (one person, because only the number matters here).
    await sql(
      `insert into public.link_claims (claim_hash, owner_id, expires_at, state, asked_by, asked_at)
       select encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), $1, now() + interval '30 minutes', 'asked', $2, now()
         from generate_series(1, 22)`, [agrim.id, leo.id]);
    expect(await asksFor(agrim)).toHaveLength(20);
  });
});

describe('a no, silence and a block read the same to the asker', () => {
  it('a no changes nothing the asker can read until the 24 hours end; then it reads like silence', async () => {
    const leo = await createUser('Leo');
    const claim = await askThroughLink(sam, agrim); // gets a no
    await askThroughLink(leo, agrim); // gets no answer
    const before = await myAsk(sam);
    const last = await lastNotification();

    const [open] = (await asksFor(agrim)).filter((a) => a.first_name === 'Sam');
    expect(await answer(agrim, open!.id, false)).toEqual({ outcome: 'closed' });
    expect(await answer(agrim, open!.id, false)).toEqual({ outcome: 'closed' });
    await expect(answer(agrim, open!.id, true)).rejects.toThrow(/^not_allowed$/);
    expect((await asksFor(agrim)).map((a) => a.first_name)).toEqual(['Leo']);

    expect(await myAsk(sam)).toEqual(before);
    expect(await ask(sam, claim)).toEqual({ status: 'asked' });
    expect(await kinds(sam, last)).toEqual([]);
    expect(await kinds(agrim, last)).toEqual([]);

    await ageAsks(sam, '24 hours 1 minute');
    await ageAsks(leo, '24 hours 1 minute');
    const [no, silence] = [await myAsk(sam), await myAsk(leo)];
    expect(Object.keys(no!).sort()).toEqual(['asked_at', 'status']);
    expect(Object.keys(silence!).sort()).toEqual(Object.keys(no!).sort());
    expect([no!.status, silence!.status]).toEqual(['closed', 'closed']);
    await expect(ask(sam, claim)).rejects.toThrow(/^not_allowed$/);

    // The owner cannot say yes to one that ran out.
    expect(await asksFor(agrim)).toEqual([]);
    const [late] = await sql<{ id: string }>('select id from public.link_claims where asked_by = $1', [leo.id]);
    await expect(answer(agrim, late!.id, true)).rejects.toThrow(/^not_allowed$/);

    await ageAsks(sam, '7 days');
    expect(await myAsk(sam)).toBeNull();
  });

  it('a block after the ask: gone for the owner for good, still `asked` for the asker', async () => {
    for (const [blocker, blocked] of [[agrim, sam], [sam, agrim]] as const) {
      await askThroughLink(sam, agrim);
      const [open] = await asksFor(agrim);
      const before = await myAsk(sam);
      await blocker.api.blockUser(blocked.id);
      expect(await asksFor(agrim)).toEqual([]);
      expect(await myAsk(sam)).toEqual(before);
      await expect(answer(agrim, open!.id, true)).rejects.toThrow(/^not_allowed$/);
      await blocker.api.unblockUser(blocked.id);
      expect(await asksFor(agrim)).toEqual([]);
      await expect(answer(agrim, open!.id, true)).rejects.toThrow(/^not_allowed$/);
      expect(await pair(agrim, sam)).toEqual([]);
    }
  });

  it('a blocked person who opened the link signed out asks as usual; the owner hears nothing', async () => {
    await agrim.api.blockUser(sam.id);
    const claim = await claimOf(agrim);
    const last = await lastNotification();
    expect(await ask(sam, claim)).toEqual({ status: 'asked' });
    expect(await ask(sam, claim)).toEqual({ status: 'asked' });
    expect(await myAsk(sam)).toMatchObject({ status: 'asked' });
    expect(await kinds(agrim, last)).toEqual([]);
    expect(await asksFor(agrim)).toEqual([]);
    await agrim.api.unblockUser(sam.id);
    expect(await asksFor(agrim)).toEqual([]);
  });

  it('connected and later removed or blocked: the card is gone, the ask reads closed', async () => {
    await askThroughLink(sam, agrim);
    await answer(agrim, (await asksFor(agrim))[0]!.id, true);
    expect(await myAsk(sam)).toMatchObject({ status: 'connected' });
    await agrim.api.blockUser(sam.id);
    const after = await myAsk(sam);
    expect(after!.status).toBe('closed');
    expect(JSON.stringify(after)).not.toContain(agrim.id);
  });

  it('met in person while the ask was open: both read it as done, also after a removal', async () => {
    const leo = await createUser('Leo');
    await askThroughLink(sam, agrim);
    await askThroughLink(leo, agrim);
    const [toLeo, toSam] = await asksFor(agrim);
    await answer(agrim, toLeo!.id, false);
    for (const asker of [sam, leo]) {
      await meet(asker, agrim);
      expect(await asksFor(agrim)).toEqual([]);
      expect(await myAsk(asker)).toMatchObject({ status: 'connected', contact: { id: agrim.id } });
      // The ask does not come back to Agrim, who would learn of the removal and could undo it.
      // The asker cannot tell from it that Agrim had said no to one of the two.
      await asker.api.removeConnection(agrim.id, false);
      expect(await asksFor(agrim)).toEqual([]);
      expect(await myAsk(asker)).toMatchObject({ status: 'closed' });
    }
    expect(await answer(agrim, toSam!.id, true)).toMatchObject({ outcome: 'already', contact: { id: sam.id } });
    expect(await pair(agrim, sam)).toHaveLength(1);
  });

  it('after a removal, a repeated yes and a repeated ask answer what is still in each network', async () => {
    const claim = await askThroughLink(sam, agrim);
    const [open] = await asksFor(agrim);
    await answer(agrim, open!.id, true);
    expect(await ask(sam, claim)).toMatchObject({ status: 'already', contact: { id: agrim.id } });
    await sam.api.removeConnection(agrim.id, false);
    expect(await answer(agrim, open!.id, true)).toMatchObject({ outcome: 'already', contact: { id: sam.id } });
    await expect(ask(sam, claim)).rejects.toThrow(/^not_allowed$/);
    expect(await pair(agrim, sam)).toHaveLength(1);
  });
});

describe('limits and access', () => {
  it('only the owner can answer; an unknown id answers the same', async () => {
    await askThroughLink(sam, agrim);
    const [open] = await asksFor(agrim);
    const leo = await createUser('Leo');
    for (const [who, id] of [[sam, open!.id], [leo, open!.id], [agrim, uuid()]] as const) {
      for (const accept of [true, false]) {
        await expect(answer(who, id, accept)).rejects.toThrow(/^not_allowed$/);
      }
    }
    // A claim nobody asked with yet has an id too. It answers nothing.
    await claimOf(agrim);
    const [held] = await sql<{ id: string }>(`select id from public.link_claims where owner_id = $1 and state = 'held'`, [agrim.id]);
    await expect(answer(agrim, held!.id, true)).rejects.toThrow(/^not_allowed$/);
    await expect(rpc(agrim, 'answer_link_ask', { p_id: open!.id, p_accept: null })).rejects.toThrow(/^invalid_input$/);
    expect(await asksFor(agrim)).toHaveLength(1);
  });

  it('two yes answers at the same moment connect once', async () => {
    await askThroughLink(sam, agrim);
    const [open] = await asksFor(agrim);
    const last = await lastNotification();
    const results = await Promise.all([answer(agrim, open!.id, true), answer(agrim, open!.id, true)]);
    expect(results.map((r) => r.outcome).sort()).toEqual(['already', 'connected']);
    expect((await kinds(sam, last)).map((n) => n.kind)).toEqual(['connected']);
  });

  it('the 31st ask in 24 hours is rate_limited; a retry of an earlier one is not', async () => {
    const claim = await askThroughLink(sam, agrim);
    await sql(
      `insert into public.link_claims (claim_hash, owner_id, expires_at, state, asked_by, asked_at)
       select encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), $1, now() + interval '30 minutes', 'closed', $2, now() - interval '1 hour'
         from generate_series(1, 29)`, [agrim.id, sam.id]);
    const next = await claimOf(agrim);
    await expect(ask(sam, next)).rejects.toThrow(/^rate_limited$/);
    expect(await ask(sam, claim)).toEqual({ status: 'asked' });
    // The refused claim is still free, and the limit is per person.
    expect(await ask(await createUser('Leo'), next)).toEqual({ status: 'asked' });
  });

  it('signed out, only claim_qr_token answers; the table is closed to everyone', async () => {
    for (const [fn, args] of [
      ['ask_to_connect', { p_claim: 'f'.repeat(64) }], ['get_link_asks', {}], ['my_link_ask', {}],
      ['answer_link_ask', { p_id: uuid(), p_accept: true }],
    ] as const) {
      const { error, status } = await anon.client.rpc(fn as never, args as never);
      expect([status, error?.code], fn).toEqual([401, '42501']);
    }
    for (const client of [sam.client, anon.client]) {
      expect((await client.from('link_claims' as never).select('owner_id')).error?.code).toBe('42501');
    }
    const [table] = await sql<{ rls: boolean; published: boolean }>(`
      select c.relrowsecurity as rls,
             exists (select 1 from pg_publication_tables t
                      where t.pubname = 'supabase_realtime' and t.tablename = 'link_claims') as published
      from pg_class c where c.oid = 'public.link_claims'::regclass`);
    expect(table).toEqual({ rls: true, published: false });
  });

  it('deleting either account removes the claims and asks between them', async () => {
    await askThroughLink(sam, agrim);
    await claimOf(agrim);
    await askThroughLink(agrim, sam);
    await agrim.api.deleteAccount();
    expect(await sql('select id from public.link_claims where owner_id = $1 or asked_by = $1', [agrim.id])).toEqual([]);
    expect(await myAsk(sam)).toBeNull();
    expect(await asksFor(sam)).toEqual([]);
    // The old token is not a signed-out newcomer: it answers like everywhere else.
    const { token } = await sam.api.createQrToken();
    await expect(claimToken(agrim, token)).rejects.toThrow(/^unauthenticated$/);
    await expect(myAsk(agrim)).rejects.toThrow(/^unauthenticated$/);
  });
});
