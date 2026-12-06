// Grants, RLS and function hygiene, checked against the catalog and through real clients.
import { beforeAll, describe, expect, it } from 'vitest';
import { createUser, introduce, meet, signedOut, sql, type TestUser } from './helpers/world.ts';

// Each functions-only table, with a column that holds a user id (for a valid filter).
const FUNCTIONS_ONLY_OWNER: Record<string, string> = {
  connections: 'user_a',
  qr_tokens: 'user_id',
  intro_requests: 'requester_id',
  intro_targets: 'target_id',
  blocks: 'blocker_id',
  reports: 'reporter_id',
  tip_dismissals: 'user_id',
  bumps: 'user_id',
};
const FUNCTIONS_ONLY = Object.keys(FUNCTIONS_ONLY_OWNER);

// The app's API. A function added to `public` later must be added here on purpose.
// submit_vouch has two forms (1 to 3 people, and build 1's one person); both are listed below.
const AUTHENTICATED_API = [
  'block_user', 'bump_connect', 'bump_status', 'cancel_intro_request', 'create_intro_request', 'create_qr_token', 'delete_account',
  'delete_conversation', 'dismiss_tips', 'get_ask_status', 'get_ask_topics', 'get_blocked',
  'get_chat', 'get_chats', 'get_inbox', 'get_my_profile', 'get_network', 'get_past_requests', 'get_profile',
  'get_tips', 'get_vouch_candidates', 'leave_conversation', 'mark_read', 'mark_tour_done', 'open_direct_chat',
  'pass_on_request', 'redeem_qr_token', 'remove_connection', 'report_user', 'respond_to_intro',
  'search_network', 'set_muted', 'set_typing', 'submit_vouch', 'unblock_user', 'update_profile',
];

describe('Catalog', () => {
  it('RLS is on for every table in public', async () => {
    const rows = await sql<{ relname: string; relrowsecurity: boolean }>(`
      select c.relname, c.relrowsecurity from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
    expect(rows.length).toBe(13);
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });

  it('anon has no privilege on any table, view or sequence in public', async () => {
    const rows = await sql(`
      select c.relname, p.privilege_type
      from pg_class c
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) p
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
        and p.grantee in (0, 'anon'::regrole)`);
    expect(rows).toEqual([]);
    const columns = await sql(`
      select table_name, column_name from information_schema.column_privileges
      where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`);
    expect(columns).toEqual([]);
  });

  it('authenticated has no table privilege on the functions-only tables', async () => {
    const rows = await sql(`
      select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'authenticated' and table_name = any($1)`,
      [FUNCTIONS_ONLY]);
    expect(rows).toEqual([]);
    const columns = await sql(`
      select table_name, column_name from information_schema.column_privileges
      where table_schema = 'public' and grantee = 'authenticated' and table_name = any($1)`,
      [FUNCTIONS_ONLY]);
    expect(columns).toEqual([]);
  });

  it('authenticated may execute exactly the API functions; the two ai_ functions are service_role only', async () => {
    const rows = await sql<{ proname: string }>(`
      select distinct p.proname from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    expect(rows.map((r) => r.proname)).toEqual(AUTHENTICATED_API);
    const vouch = await sql<{ fn: string }>(`
      select p.oid::regprocedure::text as fn from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'submit_vouch'
        and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    expect(vouch.map((r) => r.fn)).toEqual(['submit_vouch(uuid,jsonb)', 'submit_vouch(uuid,uuid,text)']);
    for (const fn of ['public.ai_network_tags(uuid)', 'public.ai_allow_call(uuid, text)']) {
      const [ai] = await sql<{ service: boolean; auth: boolean }>(`
        select has_function_privilege('service_role', $1, 'execute') as service,
               has_function_privilege('authenticated', $1, 'execute') as auth`, [fn]);
      expect(ai, fn).toEqual({ service: true, auth: false });
    }
  });

  it('the private tables (hidden messages, block and AI call logs) are closed to every API role', async () => {
    const rows = await sql<{ relname: string; rls: boolean; grants: string[] }>(`
      select c.relname, c.relrowsecurity as rls,
             array(select a.grantee::regrole::text || ':' || a.privilege_type
                   from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                   where a.grantee <> c.relowner order by 1) as grants
      from pg_class c
      where c.relnamespace = 'private'::regnamespace and c.relkind = 'r' order by 1`);
    expect(rows).toEqual([
      { relname: 'ai_calls', rls: true, grants: [] },
      { relname: 'ask_limit_exempt', rls: true, grants: [] },
      { relname: 'block_calls', rls: true, grants: [] },
      { relname: 'hidden_messages', rls: true, grants: [] },
    ]);
    const columns = await sql(`
      select table_name, column_name, grantee from information_schema.column_privileges
      where table_schema = 'private' and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')`);
    expect(columns).toEqual([]);
    // removed_at and hidden_before (conversation_members), requester_closed_at (intro_targets)
    // and tour_done_at (profiles) are never granted.
    const added = await sql(`
      select table_name, column_name, grantee from information_schema.column_privileges
      where table_schema = 'public'
        and column_name in ('removed_at', 'hidden_before', 'requester_closed_at', 'tour_done_at')
        and grantee in ('anon', 'authenticated')`);
    expect(added).toEqual([]);
  });

  it('every function in public and private pins search_path to empty; every API function is security definer', async () => {
    const rows = await sql<{ fn: string; secdef: boolean; config: string[] | null; ns: string }>(`
      select p.oid::regprocedure::text as fn, p.prosecdef as secdef, p.proconfig as config,
             p.pronamespace::regnamespace::text as ns
      from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
        and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')`);
    expect(rows.length).toBeGreaterThan(40);
    expect(rows.filter((r) => !(r.config ?? []).includes('search_path=""'))).toEqual([]);
    expect(rows.filter((r) => r.ns === 'public' && !r.secdef)).toEqual([]);
  });

  it('no function body selects *', async () => {
    const rows = await sql(`
      select p.proname from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
        and p.prosrc ~* 'select\\s+(distinct\\s+)?\\*'`);
    expect(rows).toEqual([]);
  });

  it('only messages and notifications are in the Realtime publication', async () => {
    const rows = await sql<{ tablename: string }>(`
      select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`);
    expect(rows.map((r) => r.tablename)).toEqual(['messages', 'notifications']);
  });

  it('size limits are check constraints in the database (requirement 9)', async () => {
    const rows = await sql<{ conname: string }>(`
      select conname from pg_constraint
      where connamespace = 'public'::regnamespace and contype = 'c' order by 1`);
    const names = rows.map((r) => r.conname);
    for (const name of [
      'profiles_first_name_check', 'profiles_bio_check', 'profiles_tags_check', 'messages_body_check',
      'reports_note_check', 'intro_requests_message_check', 'intro_targets_note_check',
    ]) expect(names).toContain(name);
  });
});

describe('Direct table access through the API', () => {
  let agrim: TestUser;
  let sam: TestUser;
  let priya: TestUser;
  let groupChat: string;

  beforeAll(async () => {
    agrim = await createUser('Agrim');
    sam = await createUser('Sam');
    priya = await createUser('Priya');
    await meet(sam, agrim);
    await meet(priya, sam);
    ({ conversationId: groupChat } = await introduce(agrim, sam, priya));
  });

  it('functions-only tables refuse every direct read and write, signed in or not', async () => {
    for (const client of [agrim.client, signedOut().client]) {
      for (const [table, owner] of Object.entries(FUNCTIONS_ONLY_OWNER)) {
        const from = () => client.from(table as never);
        expect((await from().select(owner)).error?.code, `${table} select`).toBe('42501');
        expect((await from().insert({ [owner]: agrim.id } as never)).error?.code, `${table} insert`).toBe('42501');
        expect((await from().update({ [owner]: agrim.id } as never).eq(owner, agrim.id)).error?.code, `${table} update`).toBe('42501');
        expect((await from().delete().eq(owner, agrim.id)).error?.code, `${table} delete`).toBe('42501');
      }
    }
  });

  it('profiles: I read my row only; nobody writes directly', async () => {
    const { data } = await agrim.client.from('profiles').select('id, first_name');
    expect(data).toEqual([{ id: agrim.id, first_name: 'Agrim' }]);
    expect((await agrim.client.from('profiles').update({ first_name: 'X' }).eq('id', agrim.id)).error?.code).toBe('42501');
    expect((await agrim.client.from('profiles').insert({ id: agrim.id, first_name: 'X', avatar: 1 })).error?.code).toBe('42501');
    expect((await agrim.client.from('profiles').delete().eq('id', agrim.id)).error?.code).toBe('42501');
    expect((await signedOut().client.from('profiles').select('id')).error?.code).toBe('42501');
  });

  it('conversations and members: readable for my conversations only, never read_at or muted, never writable', async () => {
    const outsider = await createUser('Dev');
    expect((await outsider.client.from('conversations').select('id').eq('id', groupChat)).data).toEqual([]);
    expect((await outsider.client.from('conversation_members').select('user_id').eq('conversation_id', groupChat)).data).toEqual([]);

    const mine = await agrim.client.from('conversation_members').select('user_id, role, left_at').eq('conversation_id', groupChat);
    expect(mine.data?.map((m) => m.role).sort()).toEqual(['introducer', 'requester', 'target']);
    expect((await agrim.client.from('conversation_members').select('read_at')).error?.code).toBe('42501');
    expect((await agrim.client.from('conversation_members').select('muted')).error?.code).toBe('42501');

    expect((await agrim.client.from('conversations').insert({ kind: 'direct' })).error?.code).toBe('42501');
    expect((await agrim.client.from('conversation_members').insert({ conversation_id: groupChat, user_id: outsider.id })).error?.code).toBe('42501');
    expect((await agrim.client.from('conversation_members').update({ left_at: null }).eq('conversation_id', groupChat)).error?.code).toBe('42501');
    expect((await agrim.client.from('conversation_members').delete().eq('conversation_id', groupChat)).error?.code).toBe('42501');
  });

  it('messages: no update or delete; outsiders read and write nothing', async () => {
    const outsider = await createUser('Dev');
    const sent = await agrim.api.sendMessage({ conversation_id: groupChat, body: 'hello' });
    expect((await agrim.client.from('messages').update({ body: 'edited' }).eq('id', sent.id)).error?.code).toBe('42501');
    expect((await agrim.client.from('messages').delete().eq('id', sent.id)).error?.code).toBe('42501');
    expect(await outsider.api.listMessages(groupChat)).toEqual([]);
    const raw = await outsider.client.from('messages').insert({ conversation_id: groupChat, body: 'let me in' });
    expect(raw.error?.code).toBe('42501');
  });

  it('notifications: my rows only, no writes', async () => {
    const mine = await agrim.api.listNotifications();
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((n) => n.user_id === agrim.id)).toBe(true);
    const { data } = await agrim.client.from('notifications').select('user_id').neq('user_id', agrim.id);
    expect(data).toEqual([]);
    expect((await agrim.client.from('notifications').insert({ user_id: agrim.id, kind: 'connected', actor_id: sam.id })).error?.code).toBe('42501');
    expect((await agrim.client.from('notifications').delete().eq('user_id', agrim.id)).error?.code).toBe('42501');
  });

  it('notification rows carry ids and a kind only (requirement 12)', async () => {
    const columns = await sql<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'notifications' order by ordinal_position`);
    expect(columns.map((c) => c.column_name)).toEqual([
      'id', 'user_id', 'kind', 'request_id', 'conversation_id', 'actor_id', 'created_at',
    ]);
  });
});
