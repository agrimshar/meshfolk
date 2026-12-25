// The data move of fixes F26 and F27 (supabase/migrations/20261206000100_fixes.sql, "Move each
// request's target, note and answer into intro_targets"): each request's target, note and answer
// move into intro_targets, `pending_acceptance` becomes `vouched`, a request-level `ignored`
// becomes `answered`, and an accepted request gets its closed_at.
// The suite's database already has the migration, so the move runs here on copies. The old
// intro_requests and conversations tables are built from the first migration's own text as
// temporary tables, and hold one row of each shape the old functions could write. Then the fixes
// migration's own text for the move runs on them, and its new constraints check every moved row.
// Then version 2's own text for the two tables runs on them (20261224000200_tables.sql, "Asking"):
// `answered` is gone, an ask its asker already read as closed stays closed for them, and the time
// until which it was hidden goes. The whole way, on a database with people: upgrade/upgrade.test.ts.
// All of it happens in one transaction that is rolled back: nothing is left behind.
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { env, repoRoot } from './helpers/env.ts';

const migrations = `${repoRoot}/supabase/migrations`;
const schema = readFileSync(`${migrations}/20261205000100_schema.sql`, 'utf8');
const fixes = readFileSync(`${migrations}/20261206000100_fixes.sql`, 'utf8');
const tables = readFileSync(`${migrations}/20261224000200_tables.sql`, 'utf8');

/** The text from `start` up to (not including) `end`. */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = from < 0 ? -1 : text.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`migration text not found: ${start} ... ${end}`);
  return text.slice(from, to);
}

/** The same SQL on temporary tables of the same names (pg_temp is this session's own schema). */
const onTemp = (text: string) => text.replaceAll('public.', 'pg_temp.');

const OLD_REQUESTS = onTemp(between(schema, 'create table public.intro_requests (', 'create index intro_requests_requester_idx'));
const OLD_CONVERSATIONS = onTemp(between(schema, 'create table public.conversations (', 'create unique index conversations_direct_pair_idx'));
const MOVE = onTemp(between(fixes, 'create table public.intro_targets (', 'create or replace function private.intro_requests_guard()'));
const ASKING = onTemp(
  between(tables, 'alter table public.intro_requests\n  add column cancelled_at', '-- ====='),
);

// Three people: the requester, the mutual and the person the mutual picked.
const R = '00000000-0000-4000-8000-0000000000a1';
const M = '00000000-0000-4000-8000-0000000000a2';
const T = '00000000-0000-4000-8000-0000000000a3';
const CHAT = '00000000-0000-4000-8000-0000000000c3';

// One old request of each shape, numbered like the comments below.
const ids = {
  waiting: '00000000-0000-4000-8000-000000000001',
  vouched: '00000000-0000-4000-8000-000000000002',
  accepted: '00000000-0000-4000-8000-000000000003',
  passed: '00000000-0000-4000-8000-000000000004',
  ignored: '00000000-0000-4000-8000-000000000005',
  blockedBeforeVouch: '00000000-0000-4000-8000-000000000006',
  blockedByMutual: '00000000-0000-4000-8000-000000000007',
  blockedByRequester: '00000000-0000-4000-8000-000000000008',
};
const ASKED = '2026-11-01 10:00:00+00';
const VOUCHED = '2026-11-01 11:00:00+00';
const ANSWERED = '2026-11-01 12:00:00+00';
const MASK = '2026-11-08 10:00:00+00'; // asked + 7 days: the requester's block reads waiting until then

// What the old functions wrote (20261205000400_requests.sql, 20261205000500_chats_and_safety.sql):
//   1 waiting: asked, the mutual has not answered.
//   2 vouched (pending_acceptance): the mutual picked T; T has not answered.
//   3 accepted: T accepted; answered_at set, closed_at not (old rule); one intro chat.
//   4 passed: the mutual passed before any vouch.
//   5 ignored: T ignored; answered_at = closed_at; closed_by T.
//   6 blocked before the vouch: no target.
//   7 blocked after the vouch by the mutual (of T).
//   8 blocked after the vouch by the requester (of T): masked until the 7 days end.
const OLD_ROWS = `
  insert into pg_temp.profiles (id) values ('${R}'), ('${M}'), ('${T}');
  insert into pg_temp.intro_requests
    (id, requester_id, mutual_id, target_id, message, vouch_note, status, close_reason, closed_by,
     created_at, vouched_at, answered_at, closed_at, updated_at, requester_closed_at)
  values
    ('${ids.waiting}', '${R}', '${M}', null, 'Anyone?', null, 'pending_vouch', null, null,
     '${ASKED}', null, null, null, '${ASKED}', null),
    ('${ids.vouched}', '${R}', '${M}', '${T}', 'Anyone?', 'Note 2', 'pending_acceptance', null, null,
     '${ASKED}', '${VOUCHED}', null, null, '${VOUCHED}', null),
    ('${ids.accepted}', '${R}', '${M}', '${T}', 'Anyone?', 'Note 3', 'accepted', null, null,
     '${ASKED}', '${VOUCHED}', '${ANSWERED}', null, '${ANSWERED}', null),
    ('${ids.passed}', '${R}', '${M}', null, 'Anyone?', null, 'closed', 'passed', '${M}',
     '${ASKED}', null, null, '${VOUCHED}', '${VOUCHED}', null),
    ('${ids.ignored}', '${R}', '${M}', '${T}', 'Anyone?', 'Note 5', 'closed', 'ignored', '${T}',
     '${ASKED}', '${VOUCHED}', '${ANSWERED}', '${ANSWERED}', '${ANSWERED}', null),
    ('${ids.blockedBeforeVouch}', '${R}', '${M}', null, 'Anyone?', null, 'closed', 'blocked', '${R}',
     '${ASKED}', null, null, '${VOUCHED}', '${VOUCHED}', null),
    ('${ids.blockedByMutual}', '${R}', '${M}', '${T}', 'Anyone?', 'Note 7', 'closed', 'blocked', '${M}',
     '${ASKED}', '${VOUCHED}', null, '${ANSWERED}', '${ANSWERED}', null),
    ('${ids.blockedByRequester}', '${R}', '${M}', '${T}', 'Anyone?', 'Note 8', 'closed', 'blocked', '${R}',
     '${ASKED}', '${VOUCHED}', null, '${ANSWERED}', '${ANSWERED}', '${MASK}');
  insert into pg_temp.conversations (id, kind, request_id) values ('${CHAT}', 'intro', '${ids.accepted}');
`;

interface MovedTarget {
  request_id: string;
  target_id: string;
  pick: number;
  vouch_note: string;
  status: string;
  conversation_id: string | null;
  close_reason: string | null;
  closed_by: string | null;
  answered_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MovedRequest {
  id: string;
  status: string;
  close_reason: string | null;
  closed_by: string | null;
  vouched_at: string | null;
  closed_at: string | null;
  cancelled_at: string | null;
  updated_at: string;
}

let targets: MovedTarget[];
let hidden: { request_id: string; until: string }[];
let requests: MovedRequest[];
let columns: { temp_requests: string[]; live_requests: string[]; temp_targets: string[]; live_targets: string[] };
let checks: { temp: string[]; live: string[] };

beforeAll(async () => {
  const client = new pg.Client({ connectionString: env.dbUrl });
  await client.connect();
  try {
    await client.query('begin');
    await client.query("set local time zone 'UTC'");
    await client.query('create table pg_temp.profiles (id uuid primary key)');
    await client.query(OLD_REQUESTS);
    await client.query(OLD_CONVERSATIONS);
    // Both name the guard trigger. Stand-in: a built-in trigger function.
    const guard = `create trigger intro_requests_guard before update on pg_temp.intro_requests
                   for each row execute function suppress_redundant_updates_trigger()`;
    await client.query(guard);
    await client.query(OLD_ROWS);

    await client.query(MOVE);
    hidden = (await client.query<(typeof hidden)[number]>(`
      select request_id, requester_closed_at::text as until from pg_temp.intro_targets where requester_closed_at is not null`)).rows;
    await client.query(guard);
    await client.query(ASKING);

    targets = (await client.query<MovedTarget>(`
      select request_id, target_id, pick, vouch_note, status, conversation_id, close_reason, closed_by,
             answered_at::text, closed_at::text, created_at::text, updated_at::text
      from pg_temp.intro_targets order by request_id`)).rows;
    requests = (await client.query<MovedRequest>(`
      select id, status, close_reason, closed_by, vouched_at::text, closed_at::text,
             cancelled_at::text, updated_at::text
      from pg_temp.intro_requests order by id`)).rows;
    const cols = async (table: string) =>
      (await client.query<{ attname: string }>(
        `select attname from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped order by attname`,
        [table],
      )).rows.map((r) => r.attname);
    columns = {
      temp_requests: await cols('pg_temp.intro_requests'),
      live_requests: await cols('public.intro_requests'),
      temp_targets: await cols('pg_temp.intro_targets'),
      live_targets: await cols('public.intro_targets'),
    };
    const checkDefs = async (tables: string[]) =>
      (await client.query<{ def: string }>(
        `select conname || ': ' || pg_get_constraintdef(oid) as def from pg_constraint
         where conrelid = any($1::regclass[]) and contype = 'c' order by 1`,
        [tables],
      )).rows.map((r) => r.def);
    checks = {
      temp: await checkDefs(['pg_temp.intro_requests', 'pg_temp.intro_targets']),
      live: await checkDefs(['public.intro_requests', 'public.intro_targets']),
    };
  } finally {
    await client.query('rollback');
    await client.end();
  }
});

describe('the move into intro_targets (fixes F26, F27), run on copies of the old tables', () => {
  it('ends with the columns and check constraints the live tables have', () => {
    expect(columns.temp_requests).toEqual(columns.live_requests);
    expect(columns.temp_targets).toEqual(columns.live_targets);
    expect(checks.temp).toEqual(checks.live);
  });

  it('one introduction per request that had a target, with its note, answer and chat', () => {
    const base = { target_id: T, pick: 1, created_at: VOUCHED };
    expect(targets).toEqual([
      {
        ...base, request_id: ids.vouched, vouch_note: 'Note 2', status: 'pending', conversation_id: null,
        close_reason: null, closed_by: null, answered_at: null, closed_at: null,
        updated_at: VOUCHED,
      },
      {
        ...base, request_id: ids.accepted, vouch_note: 'Note 3', status: 'accepted', conversation_id: CHAT,
        close_reason: null, closed_by: null, answered_at: ANSWERED, closed_at: null,
        updated_at: ANSWERED,
      },
      {
        ...base, request_id: ids.ignored, vouch_note: 'Note 5', status: 'closed', conversation_id: null,
        close_reason: 'ignored', closed_by: T, answered_at: ANSWERED,
        closed_at: ANSWERED, updated_at: ANSWERED,
      },
      {
        ...base, request_id: ids.blockedByMutual, vouch_note: 'Note 7', status: 'closed', conversation_id: null,
        close_reason: 'blocked', closed_by: M, answered_at: null, closed_at: ANSWERED,
        updated_at: ANSWERED,
      },
      {
        ...base, request_id: ids.blockedByRequester, vouch_note: 'Note 8', status: 'closed', conversation_id: null,
        close_reason: 'blocked', closed_by: R, answered_at: null, closed_at: ANSWERED,
        updated_at: ANSWERED,
      },
    ]);
    // The move took this along; version 2 reads it once and drops the column.
    expect(hidden).toEqual([{ request_id: ids.blockedByRequester, until: MASK }]);
  });

  it('requests: pending_acceptance is vouched, everything closed is closed for its asker, accepted gets closed_at', () => {
    expect(requests.map(({ updated_at: _u, ...rest }) => rest)).toEqual([
      { id: ids.waiting, status: 'pending_vouch', close_reason: null, closed_by: null, vouched_at: null, closed_at: null, cancelled_at: null },
      { id: ids.vouched, status: 'vouched', close_reason: null, closed_by: null, vouched_at: VOUCHED, closed_at: null, cancelled_at: null },
      // F27: an accepted request is finished at its accept.
      { id: ids.accepted, status: 'accepted', close_reason: null, closed_by: null, vouched_at: VOUCHED, closed_at: ANSWERED, cancelled_at: null },
      { id: ids.passed, status: 'closed', close_reason: 'passed', closed_by: M, vouched_at: null, closed_at: VOUCHED, cancelled_at: VOUCHED },
      { id: ids.ignored, status: 'closed', close_reason: 'cancelled', closed_by: T, vouched_at: VOUCHED, closed_at: ANSWERED, cancelled_at: ANSWERED },
      { id: ids.blockedBeforeVouch, status: 'closed', close_reason: 'blocked', closed_by: R, vouched_at: null, closed_at: VOUCHED, cancelled_at: VOUCHED },
      { id: ids.blockedByMutual, status: 'closed', close_reason: 'blocked', closed_by: M, vouched_at: VOUCHED, closed_at: ANSWERED, cancelled_at: ANSWERED },
      { id: ids.blockedByRequester, status: 'closed', close_reason: 'blocked', closed_by: R, vouched_at: VOUCHED, closed_at: ANSWERED, cancelled_at: ANSWERED },
    ]);
    // Both updates ran without a guard: updated_at is untouched.
    expect(requests.map((r) => r.updated_at)).toEqual([ASKED, VOUCHED, ANSWERED, VOUCHED, ANSWERED, VOUCHED, ANSWERED, ANSWERED]);
  });
});
