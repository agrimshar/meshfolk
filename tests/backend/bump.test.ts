// Bump: two phones bumped together get the same picture and number, and both people say yes
// (bump_connect, bump_status, bump_confirm). supabase/migrations/20261224000200_connect_safety.sql,
// and 20261224001300_ask_meet.sql for `unclear` and the cool-off.
// Bumps pair by arrival time only, so a stray open row from one test could match the next
// test's call: every test starts with empty tables and fresh users.
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConnectedContact, RedeemOutcome } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import { createUser, introduce, meet, signedOut, sql, uuid, type TestUser } from './helpers/world.ts';

type Proposal = { outcome: 'confirm'; pair_id: string; sign: { scene: number; number: number } };
type Connected = { outcome: RedeemOutcome; contact: ConnectedContact };
type Bump = Proposal | Connected | { outcome: 'waiting'; unclear?: true };

async function rpc(who: Pick<TestUser, 'client'>, fn: string, args: Record<string, unknown> = {}): Promise<Bump> {
  const { data, error } = await who.client.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as Bump;
}
const bump = (who: Pick<TestUser, 'client'>) => rpc(who, 'bump_connect');
const status = (who: Pick<TestUser, 'client'>) => rpc(who, 'bump_status');
const confirm = (who: Pick<TestUser, 'client'>, pair: string, yes: boolean) =>
  rpc(who, 'bump_confirm', { p_pair: pair, p_yes: yes });

const WAITING = { outcome: 'waiting' };
/** More than two phones in the same moment. */
const UNCLEAR = { outcome: 'waiting', unclear: true };
const CARD_FIELDS = ['avatar', 'bio', 'connected_at', 'first_name', 'id', 'tags', 'wears'];

let agrim: TestUser;
let sam: TestUser;

async function clearBumps() {
  await sql('delete from public.bumps');
  await sql('delete from public.bump_pairs');
}

beforeEach(async () => {
  await clearBumps();
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['product-design'] });
});

function proposalOf(result: Bump): Proposal {
  if (result.outcome !== 'confirm') throw new Error(`expected a proposal, got ${result.outcome}`);
  return result as Proposal;
}

function contactOf(result: Bump): ConnectedContact {
  if (!('contact' in result)) throw new Error(`expected a connection, got ${result.outcome}`);
  return result.contact;
}

/** `first` bumps, `second` bumps right after. Returns the proposal both now have. */
async function propose(first: TestUser, second: TestUser): Promise<Proposal> {
  expect((await bump(first)).outcome).toBe('waiting');
  return proposalOf(await bump(second));
}

/** The whole bump: both say yes. Returns what the second yes answered. */
async function connect(first: TestUser, second: TestUser): Promise<Bump> {
  const { pair_id } = await propose(first, second);
  expect((await confirm(first, pair_id, true)).outcome).toBe('confirm');
  return confirm(second, pair_id, true);
}

/** Move every bump and proposal of these people back in time. */
async function age(by: string, ...people: TestUser[]) {
  const ids = people.map((p) => p.id);
  await sql('update public.bumps set at = at - $2::interval where user_id = any($1)', [ids, by]);
  await sql(
    'update public.bump_pairs set made_at = made_at - $2::interval where user_a = any($1) or user_b = any($1)',
    [ids, by],
  );
}

/** Now, for the database. The ids of two people cannot be compared, the times can. */
async function lastNotification(): Promise<string> {
  const [{ last }] = await sql<{ last: string }>('select clock_timestamp()::text as last');
  return last;
}

async function notificationsSince(last: string, users: TestUser[]) {
  return sql<{ user_id: string; kind: string; actor_id: string | null }>(
    'select user_id, kind, actor_id from public.notifications where created_at > $1 and user_id = any($2) order by id',
    [last, users.map((u) => u.id)],
  );
}

async function pair(a: TestUser, b: TestUser) {
  return sql<{ user_a: string; kind: string; introduced_by: string | null; created_at: Date }>(
    `select user_a, kind, introduced_by, created_at from public.connections
      where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid)) order by user_a = $1 desc`,
    [a.id, b.id],
  );
}

describe('a time match is only a proposal', () => {
  it('both phones get the same pair and sign and nothing about the other; nobody is connected', async () => {
    const last = await lastNotification();
    const second = await propose(agrim, sam);
    expect(Object.keys(second).sort()).toEqual(['outcome', 'pair_id', 'sign']);
    expect(Object.keys(second.sign).sort()).toEqual(['number', 'scene']);
    expect(await status(agrim)).toEqual(second);
    expect(await status(sam)).toEqual(second);

    const words = JSON.stringify(second);
    for (const secret of [agrim.id, sam.id, 'Agrim', 'Sam', 'pipelines']) expect(words).not.toContain(secret);
    expect(await pair(agrim, sam)).toEqual([]);
    expect(await notificationsSince(last, [agrim, sam])).toEqual([]);
  });

  it('two calls at the same moment always pair: one waits, the other gets the proposal', async () => {
    for (let round = 0; round < 3; round += 1) {
      await clearBumps();
      const a = await createUser('Ana');
      const b = await createUser('Ben');
      const results = await Promise.all([bump(a), bump(b)]);
      expect(results.map((r) => r.outcome).sort(), `round ${round}`).toEqual(['confirm', 'waiting']);
      expect(await status(a)).toEqual(await status(b));
      expect(proposalOf(await status(a)).outcome).toBe('confirm');
    }
  });

  it('signs are in range, random, and never shared by two open proposals', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const a = await createUser('Ana');
      const b = await createUser('Ben');
      const { sign } = await propose(a, b);
      expect(Number.isInteger(sign.scene) && sign.scene >= 0 && sign.scene <= 19, `scene ${sign.scene}`).toBe(true);
      expect(Number.isInteger(sign.number) && sign.number >= 10 && sign.number <= 99, `number ${sign.number}`).toBe(true);
      seen.add(`${sign.scene}/${sign.number}`);
    }
    expect(seen.size).toBe(12);
  });

  it('more than one open bump: the closest in time is proposed', async () => {
    const dev = await createUser('Dev');
    await sql(
      `insert into public.bumps (user_id, at) values ($1, now() - interval '1 second'), ($2, now() - interval '200 milliseconds')`,
      [agrim.id, dev.id]);
    const mine = proposalOf(await bump(sam));
    expect(await status(dev)).toEqual(mine);
    expect(await status(agrim)).toEqual(UNCLEAR);
  });

  it('a third phone in the same moment: whoever is left without the right one reads that it was unclear', async () => {
    // Xeno bumps, wherever he is; then Agrim, and Sam who stands beside him.
    const xeno = await createUser('Xeno');
    expect(await bump(xeno)).toEqual(WAITING);
    const wrong = proposalOf(await bump(agrim));
    expect(await bump(sam)).toEqual(UNCLEAR);
    expect(await status(sam)).toEqual(UNCLEAR);
    // Agrim sees a sign that Sam does not have, and says no.
    expect(await status(agrim)).toEqual(wrong);
    expect(await confirm(agrim, wrong.pair_id, false)).toEqual(UNCLEAR);
    expect(await status(xeno)).toEqual(UNCLEAR);
    // The next try is a moment of its own.
    await age('3 seconds', agrim, sam, xeno);
    expect(await bump(agrim)).toEqual(WAITING);
    expect(proposalOf(await bump(sam))).toEqual(await status(agrim));
  });

  it('unclear counts phones, not people I may know of: a block makes no difference', async () => {
    const [xeno, dev] = [await createUser('Xeno'), await createUser('Dev')];
    await xeno.api.blockUser(sam.id);
    await sam.api.blockUser(dev.id);
    for (const who of [xeno, dev]) {
      await bump(who);
      await sql('update public.bump_pairs set state = $1 where state = $2', ['ended', 'open']);
    }
    expect(await bump(sam)).toEqual(UNCLEAR);
    // Two bumps of one person are one phone.
    await clearBumps();
    await sql(`insert into public.bumps (user_id, at) values ($1, now() - interval '1 second'), ($1, now() - interval '100 milliseconds')`, [xeno.id]);
    expect(await bump(sam)).toEqual(WAITING);
  });

  it('two calls 3 seconds apart do not match', async () => {
    await bump(agrim);
    await age('3 seconds', agrim);
    expect(await bump(sam)).toEqual(WAITING);
    expect(await status(agrim)).toEqual(WAITING);
    expect(await status(sam)).toEqual(WAITING);
  });

  it('the same bump felt twice answers the same proposal and writes no new row', async () => {
    const second = await propose(agrim, sam);
    const before = await sql('select id from public.bumps order by id');
    expect(await bump(sam)).toEqual(second);
    expect(await bump(agrim)).toEqual(second);
    expect(await sql('select id from public.bumps order by id')).toEqual(before);
  });

  it('a blocked pair never matches; both sides just wait', async () => {
    await agrim.api.blockUser(sam.id);
    expect(await bump(agrim)).toEqual(WAITING);
    expect(await bump(sam)).toEqual(WAITING);
    expect(await status(agrim)).toEqual(WAITING);
    expect(await status(sam)).toEqual(WAITING);
    expect(await sql('select id from public.bump_pairs')).toEqual([]);
  });
});

describe('both say yes', () => {
  it('the second yes connects them once, and both see the other', async () => {
    const last = await lastNotification();
    const proposal = await propose(agrim, sam);
    // The first yes answers the proposal again, however often it is pressed.
    expect(await confirm(agrim, proposal.pair_id, true)).toEqual(proposal);
    expect(await confirm(agrim, proposal.pair_id, true)).toEqual(proposal);
    expect(await status(sam)).toEqual(proposal);
    expect(await pair(agrim, sam)).toEqual([]);

    const result = await confirm(sam, proposal.pair_id, true);
    expect(result).toMatchObject({
      outcome: 'connected',
      contact: { id: agrim.id, first_name: 'Agrim', bio: 'Data pipelines.', tags: ['data-engineering'] },
    });
    expect(Object.keys(result).sort()).toEqual(['contact', 'last_met_at', 'met_again', 'outcome']);
    expect(Object.keys(contactOf(result)).sort()).toEqual(CARD_FIELDS);
    const rows = await pair(sam, agrim);
    expect(rows.map((r) => [r.kind, r.introduced_by])).toEqual([['met', null], ['met', null]]);
    expect(new Date(contactOf(result).connected_at).getTime()).toBe(rows[0]!.created_at.getTime());

    const other = await status(agrim);
    expect(other).toMatchObject({ outcome: 'connected', contact: { id: sam.id, first_name: 'Sam', bio: 'Designer.' } });
    expect(Object.keys(contactOf(other)).sort()).toEqual(CARD_FIELDS);
    expect(await status(sam)).toEqual(result);
    // Late or repeated answers, a no too, only read what happened.
    expect(await confirm(agrim, proposal.pair_id, true)).toEqual(other);
    expect(await confirm(agrim, proposal.pair_id, false)).toEqual(other);
    expect(await pair(agrim, sam)).toHaveLength(2);

    const notes = await notificationsSince(last, [agrim, sam]);
    expect(notes).toHaveLength(2);
    expect(notes).toEqual(expect.arrayContaining([
      { user_id: agrim.id, kind: 'connected', actor_id: sam.id },
      { user_id: sam.id, kind: 'connected', actor_id: agrim.id },
    ]));
  });

  it('two yes answers at the same moment connect once', async () => {
    for (let round = 0; round < 3; round += 1) {
      await clearBumps();
      const a = await createUser('Ana');
      const b = await createUser('Ben');
      const last = await lastNotification();
      const { pair_id } = await propose(a, b);
      const results = await Promise.all([confirm(a, pair_id, true), confirm(b, pair_id, true)]);
      expect(results.map((r) => r.outcome).sort(), `round ${round}`).toEqual(['confirm', 'connected']);
      expect((await pair(a, b)).map((r) => r.kind)).toEqual(['met', 'met']);
      expect(await notificationsSince(last, [a, b])).toHaveLength(2);
      expect((await status(a)).outcome).toBe('connected');
      expect((await status(b)).outcome).toBe('connected');
    }
  });

  it('already: nothing changes and nobody is notified', async () => {
    await meet(agrim, sam);
    const before = await pair(agrim, sam);
    const last = await lastNotification();
    expect(await connect(agrim, sam)).toMatchObject({ outcome: 'already', contact: { id: agrim.id } });
    expect(await status(agrim)).toMatchObject({ outcome: 'already', contact: { id: sam.id } });
    expect(await pair(agrim, sam)).toEqual(before);
    expect(await notificationsSince(last, [agrim, sam])).toEqual([]);
  });

  it('upgraded: an introduced pair meets; both rows become met; both get `upgraded`', async () => {
    const priya = await createUser('Priya', { bio: 'Raised two seed rounds.', tags: ['fundraising'] });
    await meet(sam, agrim);
    await meet(priya, sam);
    await introduce(agrim, sam, priya);
    expect((await pair(agrim, priya)).map((r) => r.kind)).toEqual(['introduced', 'introduced']);
    const last = await lastNotification();
    expect(await connect(priya, agrim)).toMatchObject({
      outcome: 'upgraded', contact: { id: priya.id, bio: 'Raised two seed rounds.' },
    });
    expect((await pair(agrim, priya)).map((r) => [r.kind, r.introduced_by])).toEqual([['met', null], ['met', null]]);
    const notes = await notificationsSince(last, [agrim, priya]);
    expect(notes).toHaveLength(2);
    expect(notes).toEqual(expect.arrayContaining([
      { user_id: priya.id, kind: 'upgraded', actor_id: agrim.id },
      { user_id: agrim.id, kind: 'upgraded', actor_id: priya.id },
    ]));
  });

  it('reconnected: after a one-way removal the missing row comes back with the first date', async () => {
    await meet(agrim, sam);
    const [{ created_at: first }] = await pair(agrim, sam);
    await sam.api.removeConnection(agrim.id, false);
    const last = await lastNotification();
    const result = await connect(agrim, sam);
    expect(result.outcome).toBe('reconnected');
    expect(new Date(contactOf(result).connected_at).getTime()).toBe(first.getTime());
    expect((await pair(agrim, sam)).map((r) => [r.kind, r.created_at.getTime()])).toEqual([
      ['met', first.getTime()],
      ['met', first.getTime()],
    ]);
    expect((await notificationsSince(last, [agrim, sam])).map((n) => n.kind)).toEqual(['connected', 'connected']);
  });
});

describe('a no, a timeout and a block all read `waiting`', () => {
  it('one no ends it for both; no later yes connects them', async () => {
    const last = await lastNotification();
    const { pair_id } = await propose(agrim, sam);
    await confirm(agrim, pair_id, true);
    expect(await confirm(sam, pair_id, false)).toEqual(WAITING);
    expect(await status(agrim)).toEqual(WAITING);
    expect(await confirm(sam, pair_id, true)).toEqual(WAITING);
    expect(await confirm(agrim, pair_id, true)).toEqual(WAITING);
    expect(await pair(agrim, sam)).toEqual([]);
    expect(await notificationsSince(last, [agrim, sam])).toEqual([]);
  });

  it('30 seconds without both answers end it', async () => {
    const { pair_id } = await propose(agrim, sam);
    await confirm(agrim, pair_id, true);
    await age('31 seconds', agrim, sam);
    expect(await status(agrim)).toEqual(WAITING);
    expect(await confirm(sam, pair_id, true)).toEqual(WAITING);
    expect(await pair(agrim, sam)).toEqual([]);
  });

  it('a block in between: over for the blocked one, and no yes connects them', async () => {
    const proposal = await propose(agrim, sam);
    await confirm(agrim, proposal.pair_id, true);
    await sam.api.blockUser(agrim.id);
    expect(await status(agrim)).toEqual(WAITING);
    expect(await confirm(agrim, proposal.pair_id, true)).toEqual(WAITING);
    // Sam must not learn from it that Agrim, whom he blocked, is the one he bumped: his
    // proposal looks open until its 30 seconds end, as it would had he blocked someone else.
    expect(await confirm(sam, proposal.pair_id, true)).toEqual(proposal);
    expect(await pair(agrim, sam)).toEqual([]);
    await age('31 seconds', agrim, sam);
    expect(await status(sam)).toEqual(WAITING);
  });

  it('a block after they connected hides the card from both', async () => {
    await connect(agrim, sam);
    await sam.api.blockUser(agrim.id);
    expect(await status(agrim)).toEqual(WAITING);
    expect(await status(sam)).toEqual(WAITING);
  });

  it('a new bump ends the open proposal, so a wrong pair does not hold anyone up', async () => {
    const dev = await createUser('Dev');
    const wrong = await propose(dev, agrim); // Dev is the stranger in the way
    await confirm(dev, wrong.pair_id, true);
    await age('2 seconds', agrim, dev);
    expect(await bump(agrim)).toEqual(WAITING);
    expect(await status(dev)).toEqual(WAITING);
    const right = proposalOf(await bump(sam));
    expect(right.pair_id).not.toBe(wrong.pair_id);
    await confirm(agrim, right.pair_id, true);
    expect((await confirm(sam, right.pair_id, true)).outcome).toBe('connected');
    expect(await confirm(agrim, wrong.pair_id, true)).toEqual(WAITING);
    expect(await pair(agrim, dev)).toEqual([]);
  });

  it('the answer to a proposal that is not mine, or does not exist, is `waiting` and changes nothing', async () => {
    const dev = await createUser('Dev');
    const proposal = await propose(agrim, sam);
    await confirm(agrim, proposal.pair_id, true);
    for (const id of [proposal.pair_id, uuid()]) {
      expect(await confirm(dev, id, true)).toEqual(WAITING);
      expect(await confirm(dev, id, false)).toEqual(WAITING);
    }
    expect(await status(sam)).toEqual(proposal);
    await expect(rpc(sam, 'bump_confirm', { p_pair: proposal.pair_id, p_yes: null })).rejects.toThrow(/^invalid_input$/);
    expect((await confirm(sam, proposal.pair_id, true)).outcome).toBe('connected');
    expect(await confirm(dev, proposal.pair_id, true)).toEqual(WAITING);
  });

  it('bump_status never shows another person\'s bump, and forgets mine after 60 seconds', async () => {
    const dev = await createUser('Dev');
    await connect(agrim, sam);
    expect(await status(dev)).toEqual(WAITING);
    expect((await bump(dev)).outcome).toBe('waiting'); // next to their finished pair, and not part of it
    expect((await status(dev)).outcome).toBe('waiting');
    await age('40 seconds', agrim, sam);
    expect((await status(agrim)).outcome).toBe('connected');
    await age('21 seconds', agrim, sam);
    expect(await status(agrim)).toEqual(WAITING);
  });
});

describe('someone who bumps in a loop', () => {
  it('has one bump that can be found, not one per call', async () => {
    await bump(agrim);
    await sql(`update public.bumps set at = at - interval '500 milliseconds' where user_id = $1`, [agrim.id]);
    await bump(agrim);
    const first = proposalOf(await bump(sam));
    expect(await status(agrim)).toEqual(first);
    // The older bump is not there for the next person.
    expect(await bump(await createUser('Dev'))).toEqual(UNCLEAR);
  });

  it('the 21st bump in 10 minutes is rate_limited; other people are not', async () => {
    for (let i = 0; i < 20; i += 1) expect(await bump(agrim), `call ${i + 1}`).toEqual(WAITING);
    await expect(bump(agrim)).rejects.toThrow(/^rate_limited$/);
    await age('2 seconds', agrim);
    expect(await bump(sam)).toEqual(WAITING);
    await age('10 minutes', agrim);
    expect(['waiting', 'confirm']).toContain((await bump(agrim)).outcome);
  });

  it('five proposals that nobody answered start a cool-off, until the first is 30 minutes old', async () => {
    for (let i = 0; i < 5; i += 1) {
      const person = await createUser('Person');
      await propose(person, agrim);
      await age('31 seconds', agrim, person);
    }
    await expect(bump(agrim)).rejects.toThrow(/^rate_limited$/);
    // The people he landed next to are not in it.
    await propose(await createUser('Leo'), sam);
    await age('26 minutes', agrim);
    await expect(bump(agrim)).rejects.toThrow(/^rate_limited$/);
    await age('4 minutes', agrim);
    expect((await bump(agrim)).outcome).toBe('waiting');
  });

  it('leaving five for another try counts too, but only for the one who left', async () => {
    const others = [];
    for (let i = 0; i < 5; i += 1) {
      const person = await createUser('Person');
      await propose(person, agrim);
      await age('2 seconds', agrim, person);
      others.push(person);
    }
    // The fifth is still open; bumping again leaves it, and that is the one too many.
    expect(await bump(agrim)).toEqual(WAITING);
    await expect(bump(agrim)).rejects.toThrow(/^rate_limited$/);
    await age('2 seconds', agrim);
    expect(await sql('select 1 from public.bump_pairs where dropped_by = any($1)', [others.map((o) => o.id)])).toEqual([]);
  });

  it('somebody else in the way never locks me out: only a proposal that I left without an answer counts', async () => {
    const endings: ((pairId: string, stranger: TestUser) => Promise<unknown>)[] = [
      (pairId) => confirm(agrim, pairId, false),
      (pairId, stranger) => confirm(stranger, pairId, false),
      (_pairId, stranger) => age('2 seconds', stranger).then(() => bump(stranger)),
      // I said yes, and they never did.
      (pairId) => confirm(agrim, pairId, true).then(() => age('31 seconds', agrim)),
      (pairId) => confirm(agrim, pairId, true).then(() => age('2 seconds', agrim)),
    ];
    for (const end of [...endings, ...endings]) {
      const stranger = await createUser('Stranger');
      const { pair_id } = await propose(stranger, agrim);
      await end(pair_id, stranger);
      await age('2 seconds', agrim, stranger);
    }
    expect((await connect(sam, agrim)).outcome).toBe('connected');
  });

  it('connections do not count, so meeting many people is never held up', async () => {
    for (let i = 0; i < 6; i += 1) {
      const person = await createUser('Person');
      expect((await connect(person, agrim)).outcome).toBe('connected');
      await age('2 seconds', agrim, person);
    }
    expect(await bump(agrim)).toEqual(WAITING);
  });

  it('gets the same person at most three times, so cannot push them into the cool-off alone', async () => {
    for (let i = 0; i < 3; i += 1) {
      const { pair_id } = await propose(agrim, sam);
      await confirm(sam, pair_id, false);
      await age('2 seconds', agrim, sam);
    }
    expect(await bump(agrim)).toEqual(WAITING);
    expect(await bump(sam)).toEqual(WAITING);
    // Sam still bumps with the person he meets, though Agrim's bump is as close.
    const dev = await createUser('Dev');
    const third = proposalOf(await bump(dev));
    expect([await status(sam), await status(agrim)]).toContainEqual(third);
    await clearBumps();
    expect((await connect(sam, dev)).outcome).toBe('connected');
  });
});

describe('access', () => {
  it('a signed-out caller is rejected by all three, and nobody calls the private helpers', async () => {
    for (const [fn, args] of [
      ['bump_connect', {}], ['bump_status', {}], ['bump_confirm', { p_pair: uuid(), p_yes: true }],
    ] as const) {
      const raw = await fetch(`${env.apiUrl}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: env.anonKey, 'content-type': 'application/json' },
        body: JSON.stringify(args),
      });
      expect(raw.status, fn).toBe(401);
    }
    const grants = await sql<{ fn: string; anon: boolean; auth: boolean; service: boolean; public: boolean }>(`
      select f::text as fn,
             has_function_privilege('anon', f, 'execute') as anon,
             has_function_privilege('authenticated', f, 'execute') as auth,
             has_function_privilege('service_role', f, 'execute') as service,
             exists (select 1 from aclexplode((select proacl from pg_proc where oid = f)) a
                      where a.grantee = 0) as public
      from unnest(array['public.bump_connect()', 'public.bump_status()', 'public.bump_confirm(uuid, boolean)',
                        'private.connect_in_person(uuid, uuid, text)', 'private.bump_view(uuid, uuid)',
                        'private.contact_card(uuid, uuid)', 'private.lock_pair(uuid, uuid)']::regprocedure[]) as f
      order by 1`);
    const api = { anon: false, auth: true, service: false, public: false };
    const helper = { ...api, auth: false };
    expect(grants).toEqual([
      { fn: 'bump_confirm(uuid,boolean)', ...api },
      { fn: 'bump_connect()', ...api },
      { fn: 'bump_status()', ...api },
      { fn: 'private.bump_view(uuid,uuid)', ...helper },
      { fn: 'private.connect_in_person(uuid,uuid,text)', ...helper },
      { fn: 'private.contact_card(uuid,uuid)', ...helper },
      { fn: 'private.lock_pair(uuid,uuid)', ...helper },
    ]);
  });

  it('nobody reads or writes the two tables directly, and Realtime does not carry them', async () => {
    const proposal = await propose(agrim, sam);
    for (const client of [agrim.client, signedOut().client]) {
      for (const [table, owner] of [['bumps', 'user_id'], ['bump_pairs', 'user_a']] as const) {
        const from = () => client.from(table as never);
        expect((await from().select(owner)).error?.code).toBe('42501');
        expect((await from().insert({ [owner]: agrim.id } as never)).error?.code).toBe('42501');
        expect((await from().update({ [owner]: sam.id } as never).eq(owner, agrim.id)).error?.code).toBe('42501');
        expect((await from().delete().eq(owner, agrim.id)).error?.code).toBe('42501');
      }
      const helper = await client.rpc('connect_in_person' as never, { p_a: agrim.id, p_b: sam.id, p_how: 'bump' } as never);
      expect(helper.error).not.toBeNull();
    }
    expect(await status(sam)).toEqual(proposal);
    expect(await pair(agrim, sam)).toEqual([]);
    const tables = await sql<{ rls: boolean; published: boolean }>(`
      select c.relrowsecurity as rls,
             exists (select 1 from pg_publication_tables t
                      where t.pubname = 'supabase_realtime' and t.tablename = c.relname) as published
      from pg_class c where c.oid in ('public.bumps'::regclass, 'public.bump_pairs'::regclass)`);
    expect(tables).toEqual([{ rls: true, published: false }, { rls: true, published: false }]);
  });

  it('the tables store no name, sentence, tags or face, and the database refuses a connection without both answers', async () => {
    const columns = await sql<{ table_name: string; cols: string[] }>(`
      select table_name, array_agg(column_name::text order by ordinal_position) as cols
      from information_schema.columns
      where table_schema = 'public' and table_name in ('bumps', 'bump_pairs') group by 1 order by 1`);
    expect(columns).toEqual([
      { table_name: 'bump_pairs', cols: ['id', 'user_a', 'user_b', 'scene', 'number', 'made_at', 'a_yes', 'b_yes', 'state', 'outcome', 'dropped_by'] },
      { table_name: 'bumps', cols: ['id', 'user_id', 'at', 'pair_id'] },
    ]);
    const { pair_id } = await propose(agrim, sam);
    await confirm(agrim, pair_id, true);
    await expect(sql(`update public.bump_pairs set state = 'connected', outcome = 'connected' where id = $1`, [pair_id]))
      .rejects.toThrow(/bump_pairs_shape_check/);
  });

  it('deleting an account removes its bumps and proposals; the other person reads `waiting`', async () => {
    const dev = await createUser('Dev');
    await connect(agrim, sam);
    await age('2 seconds', agrim, sam);
    await propose(agrim, dev);
    await agrim.api.deleteAccount();
    expect(await sql('select id from public.bump_pairs')).toEqual([]);
    expect(await sql('select id from public.bumps')).toEqual([]);
    expect(await status(sam)).toEqual(WAITING);
    expect(await status(dev)).toEqual(WAITING);
  });
});
