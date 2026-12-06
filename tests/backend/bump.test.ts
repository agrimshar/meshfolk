// Bump: two phones bumped together connect the two people (bump_connect, bump_status).
// Bumps pair by arrival time only, so a stray open row from one test could match the next
// test's call: every test starts with an empty table and fresh users.
import { beforeEach, describe, expect, it } from 'vitest';
import type { BumpResult, ConnectedContact } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import { createUser, expectApiError, introduce, meet, signedOut, sql, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;

beforeEach(async () => {
  await sql('delete from public.bumps');
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['product-design'] });
});

async function lastNotification(): Promise<number> {
  const [{ last }] = await sql<{ last: string }>('select coalesce(max(id), 0) as last from public.notifications');
  return Number(last);
}

async function notificationsSince(last: number, users: TestUser[]) {
  return sql<{ user_id: string; kind: string; actor_id: string | null }>(
    'select user_id, kind, actor_id from public.notifications where id > $1 and user_id = any($2) order by id',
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

function contactOf(result: BumpResult): ConnectedContact {
  if (result.outcome === 'waiting') throw new Error('expected a match');
  return result.contact;
}

const CARD_FIELDS = ['avatar', 'bio', 'connected_at', 'first_name', 'id', 'tags'];

describe('a match', () => {
  it('two people within 1.5 seconds: the first waits, the second connects; both see the other', async () => {
    const last = await lastNotification();
    expect(await agrim.api.bumpConnect()).toEqual({ outcome: 'waiting' });
    const second = await sam.api.bumpConnect();
    expect(second).toMatchObject({
      outcome: 'connected',
      contact: { id: agrim.id, first_name: 'Agrim', bio: 'Data pipelines.', tags: ['data-engineering'] },
    });
    expect(Object.keys(contactOf(second)).sort()).toEqual(CARD_FIELDS);
    expect(Object.keys(second).sort()).toEqual(['contact', 'outcome']);

    const rows = await pair(sam, agrim);
    expect(rows.map((r) => [r.kind, r.introduced_by])).toEqual([['met', null], ['met', null]]);
    expect(new Date(contactOf(second).connected_at).getTime()).toBe(rows[0]!.created_at.getTime());

    const status = await agrim.api.bumpStatus();
    expect(status).toMatchObject({ outcome: 'connected', contact: { id: sam.id, first_name: 'Sam', bio: 'Designer.' } });
    expect(Object.keys(contactOf(status)).sort()).toEqual(CARD_FIELDS);
    expect(new Date(contactOf(status).connected_at).getTime()).toBe(rows[1]!.created_at.getTime());
    expect(await sam.api.bumpStatus()).toEqual(second);

    expect(await notificationsSince(last, [agrim, sam])).toEqual(
      expect.arrayContaining([
        { user_id: agrim.id, kind: 'connected', actor_id: sam.id },
        { user_id: sam.id, kind: 'connected', actor_id: agrim.id },
      ]),
    );
    expect(await notificationsSince(last, [agrim, sam])).toHaveLength(2);
  });

  it('two calls at the same moment always pair: one waits, the other connects', async () => {
    for (let round = 0; round < 3; round += 1) {
      await sql('delete from public.bumps');
      const a = await createUser('Ana');
      const b = await createUser('Ben');
      const results = await Promise.all([a.api.bumpConnect(), b.api.bumpConnect()]);
      expect(results.map((r) => r.outcome).sort(), `round ${round}`).toEqual(['connected', 'waiting']);
      expect((await pair(a, b)).map((r) => r.kind)).toEqual(['met', 'met']);
      expect((await a.api.bumpStatus()).outcome).toBe('connected');
      expect((await b.api.bumpStatus()).outcome).toBe('connected');
    }
  });

  it('the same bump felt twice answers the same match and writes no new row', async () => {
    await agrim.api.bumpConnect();
    const match = await sam.api.bumpConnect();
    const before = await sql('select id from public.bumps order by id');
    expect(await sam.api.bumpConnect()).toEqual(match);
    expect((await agrim.api.bumpConnect()).outcome).toBe('connected');
    expect(await sql('select id from public.bumps order by id')).toEqual(before);
  });

  it('two calls 3 seconds apart do not match and write no connection', async () => {
    expect(await agrim.api.bumpConnect()).toEqual({ outcome: 'waiting' });
    await sql(`update public.bumps set at = at - interval '3 seconds' where user_id = $1`, [agrim.id]);
    expect(await sam.api.bumpConnect()).toEqual({ outcome: 'waiting' });
    expect(await pair(agrim, sam)).toEqual([]);
    expect(await agrim.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    expect(await sam.api.bumpStatus()).toEqual({ outcome: 'waiting' });
  });

  it('a blocked pair never matches; both sides just wait', async () => {
    await agrim.api.blockUser(sam.id);
    expect(await agrim.api.bumpConnect()).toEqual({ outcome: 'waiting' });
    expect(await sam.api.bumpConnect()).toEqual({ outcome: 'waiting' });
    expect(await agrim.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    expect(await sam.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    expect(await pair(agrim, sam)).toEqual([]);
  });
});

describe('what a bump did (same rules as a scan)', () => {
  it('already: nothing changes and nobody is notified', async () => {
    await meet(agrim, sam);
    const before = await pair(agrim, sam);
    const last = await lastNotification();
    await agrim.api.bumpConnect();
    const result = await sam.api.bumpConnect();
    expect(result).toMatchObject({ outcome: 'already', contact: { id: agrim.id } });
    expect(await pair(agrim, sam)).toEqual(before);
    expect(await notificationsSince(last, [agrim, sam])).toEqual([]);
    expect(await agrim.api.bumpStatus()).toMatchObject({ outcome: 'already', contact: { id: sam.id } });
  });

  it('upgraded: an introduced pair meets; both rows become met; both get `upgraded`', async () => {
    const priya = await createUser('Priya', { bio: 'Raised two seed rounds.', tags: ['fundraising'] });
    await meet(sam, agrim);
    await meet(priya, sam);
    await introduce(agrim, sam, priya);
    expect((await pair(agrim, priya)).map((r) => r.kind)).toEqual(['introduced', 'introduced']);
    const last = await lastNotification();
    await priya.api.bumpConnect();
    const result = await agrim.api.bumpConnect();
    expect(result).toMatchObject({ outcome: 'upgraded', contact: { id: priya.id, bio: 'Raised two seed rounds.' } });
    expect((await pair(agrim, priya)).map((r) => [r.kind, r.introduced_by])).toEqual([['met', null], ['met', null]]);
    expect(await notificationsSince(last, [agrim, priya])).toEqual(
      expect.arrayContaining([
        { user_id: priya.id, kind: 'upgraded', actor_id: agrim.id },
        { user_id: agrim.id, kind: 'upgraded', actor_id: priya.id },
      ]),
    );
    expect(await notificationsSince(last, [agrim, priya])).toHaveLength(2);
  });

  it('reconnected: after a one-way removal the missing row comes back with the first date', async () => {
    await meet(agrim, sam);
    const [{ created_at: first }] = await pair(agrim, sam);
    await sam.api.removeConnection(agrim.id, false);
    const last = await lastNotification();
    await agrim.api.bumpConnect();
    const result = await sam.api.bumpConnect();
    expect(result.outcome).toBe('reconnected');
    expect(new Date(contactOf(result).connected_at).getTime()).toBe(first.getTime());
    expect((await pair(agrim, sam)).map((r) => [r.kind, r.created_at.getTime()])).toEqual([
      ['met', first.getTime()],
      ['met', first.getTime()],
    ]);
    expect((await notificationsSince(last, [agrim, sam])).map((n) => n.kind)).toEqual(['connected', 'connected']);
  });
});

describe('bump_status', () => {
  it('never shows another person\'s bump', async () => {
    const dev = await createUser('Dev');
    await agrim.api.bumpConnect();
    await sam.api.bumpConnect();
    expect(await dev.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    // Dev's own bump lands next to their matched rows but does not join them.
    expect(await dev.api.bumpConnect()).toEqual({ outcome: 'waiting' });
    expect(await dev.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    expect(JSON.stringify(await dev.api.bumpStatus())).not.toContain(agrim.id);
  });

  it('answers waiting once my last bump is older than 10 seconds', async () => {
    await agrim.api.bumpConnect();
    await sam.api.bumpConnect();
    expect((await agrim.api.bumpStatus()).outcome).toBe('connected');
    await sql(`update public.bumps set at = at - interval '11 seconds' where user_id = $1`, [agrim.id]);
    expect(await agrim.api.bumpStatus()).toEqual({ outcome: 'waiting' });
  });

  it('answers waiting after one of us blocks the other', async () => {
    await agrim.api.bumpConnect();
    await sam.api.bumpConnect();
    await sam.api.blockUser(agrim.id);
    expect(await agrim.api.bumpStatus()).toEqual({ outcome: 'waiting' });
  });
});

describe('limits and access', () => {
  it('the 61st bump in 10 minutes is rate_limited', async () => {
    for (let i = 0; i < 60; i += 1) {
      expect((await agrim.api.bumpConnect()).outcome, `call ${i + 1}`).toBe('waiting');
    }
    await expectApiError(agrim.api.bumpConnect(), 'rate_limited');
    // The limit is per person: Sam's bump still goes through (it may pair with one of Agrim's).
    expect(['waiting', 'connected']).toContain((await sam.api.bumpConnect()).outcome);
  });

  it('a signed-out caller is rejected by both functions, and anon cannot execute them', async () => {
    await expectApiError(signedOut().api.bumpConnect(), 'unauthenticated');
    await expectApiError(signedOut().api.bumpStatus(), 'unauthenticated');
    for (const fn of ['bump_connect', 'bump_status']) {
      const raw = await fetch(`${env.apiUrl}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: env.anonKey, 'content-type': 'application/json' },
        body: '{}',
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
      from unnest(array['public.bump_connect()', 'public.bump_status()',
                        'private.connect_in_person(uuid, uuid)']::regprocedure[]) as f
      order by 1`);
    expect(grants).toEqual([
      { fn: 'bump_connect()', anon: false, auth: true, service: false, public: false },
      { fn: 'bump_status()', anon: false, auth: true, service: false, public: false },
      { fn: 'private.connect_in_person(uuid,uuid)', anon: false, auth: false, service: false, public: false },
    ]);
  });

  it('nobody reads or writes public.bumps directly, and nobody calls the private helper', async () => {
    await agrim.api.bumpConnect();
    for (const client of [agrim.client, signedOut().client]) {
      const from = () => client.from('bumps');
      expect((await from().select('user_id')).error?.code).toBe('42501');
      expect((await from().insert({ user_id: agrim.id })).error?.code).toBe('42501');
      expect((await from().update({ state: 'matched' }).eq('user_id', agrim.id)).error?.code).toBe('42501');
      expect((await from().delete().eq('user_id', agrim.id)).error?.code).toBe('42501');
      const helper = await client.rpc('connect_in_person' as never, { p_a: agrim.id, p_b: sam.id } as never);
      expect(helper.error).not.toBeNull();
    }
    expect(await pair(agrim, sam)).toEqual([]);
    const [table] = await sql<{ rls: boolean; published: boolean }>(`
      select c.relrowsecurity as rls,
             exists (select 1 from pg_publication_tables t
                      where t.pubname = 'supabase_realtime' and t.tablename = 'bumps') as published
      from pg_class c where c.oid = 'public.bumps'::regclass`);
    expect(table).toEqual({ rls: true, published: false });
  });

  it('the table stores no name, sentence, tags or face', async () => {
    const columns = await sql<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'bumps' order by ordinal_position`);
    expect(columns.map((c) => c.column_name)).toEqual(['id', 'user_id', 'at', 'state', 'matched_with', 'outcome']);
  });

  it('deleting an account removes its bumps and the rows matched with it', async () => {
    const dev = await createUser('Dev');
    await agrim.api.bumpConnect();
    await sam.api.bumpConnect();
    await sql(`update public.bumps set at = at - interval '5 seconds'`);
    await agrim.api.bumpConnect(); // an open row of Agrim's too
    await dev.api.bumpConnect(); // matches Agrim's open row
    const before = await sql<{ n: string }>(
      'select count(*) as n from public.bumps where user_id = $1 or matched_with = $1', [agrim.id]);
    expect(Number(before[0]!.n)).toBe(4);

    await agrim.api.deleteAccount();
    expect(await sql('select id from public.bumps where user_id = $1 or matched_with = $1', [agrim.id])).toEqual([]);
    expect(await sam.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    expect(await dev.api.bumpStatus()).toEqual({ outcome: 'waiting' });
  });
});
