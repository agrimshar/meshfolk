// Requests set up from the test process, for the runs that need a state the UI reaches only
// slowly or not at all (fixes F24 to F27): a REST session per account, the app's server
// functions called as that account, new accounts that meet someone through the real QR
// functions, and request times moved back in the database.
//
// Moving times back is the only write that skips the server functions. It runs as
// supabase_admin with triggers off (session_replication_role = replica), like the seeds and
// done-means.mjs "Past requests" step, and only on the local stack (`supabase status`).
// Nothing here opens a browser.
import { createRequire } from 'node:module';
import path from 'node:path';

import { localDbUrl, repoRoot } from './env.mjs';

/** The local stack's settings for these calls: readEnv() from env.mjs. */
async function rest(env, url, { token, body, method = 'POST' } = {}) {
  const res = await fetch(`${env.supabaseUrl}${url}`, {
    method,
    headers: {
      apikey: env.anonKey,
      Authorization: `Bearer ${token ?? env.anonKey}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: res.status, ok: res.ok, body: parsed };
}

/** Sign in with a password: { token, userId }. Throws when the stack refuses. */
export async function session(env, email, password) {
  const r = await rest(env, '/auth/v1/token?grant_type=password', { body: { email, password } });
  if (!r.ok) throw new Error(`sign in ${email}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  return { token: r.body.access_token, userId: r.body.user.id, email };
}

/**
 * A new account through the public sign-up (email confirmation is off on the local stack),
 * with a profile from update_profile. Returns its session.
 */
export async function signUp(env, email, password, profile) {
  const r = await rest(env, '/auth/v1/signup', { body: { email, password } });
  if (!r.ok) throw new Error(`sign up ${email}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  const s = r.body.access_token ? { token: r.body.access_token, userId: r.body.user.id, email } : await session(env, email, password);
  const p = await rpc(env, s, 'update_profile', {
    p_first_name: profile.first_name,
    p_bio: profile.bio ?? '',
    p_tags: profile.tags ?? [],
    p_avatar: profile.avatar ?? 4,
  });
  if (!p.ok) throw new Error(`update_profile ${email}: ${p.status} ${JSON.stringify(p.body).slice(0, 200)}`);
  // Made outside the seed and onboarding, so past the guided tour (fixes F17), as the seed leaves its accounts.
  const t = await rpc(env, s, 'mark_tour_done');
  if (!t.ok) throw new Error(`mark_tour_done ${email}: ${t.status} ${JSON.stringify(t.body).slice(0, 200)}`);
  return s;
}

/** A server function called as `who` ({ token }). Returns { status, ok, body }; never throws on a refusal. */
export function rpc(env, who, fn, args = {}) {
  return rest(env, `/rest/v1/rpc/${fn}`, { token: who.token, body: args });
}

/** The same, but throws on a refusal and returns the body. */
export async function call(env, who, fn, args = {}) {
  const r = await rpc(env, who, fn, args);
  if (!r.ok) throw new Error(`${fn} as ${who.email ?? who.userId}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.body;
}

/** The refusal code of a server function ('ask_open', 'not_allowed', ...), or null when it was accepted. */
export async function refusal(env, who, fn, args = {}) {
  const r = await rpc(env, who, fn, args);
  return r.ok ? null : String(r.body?.message ?? r.body?.code ?? r.status);
}

/** `owner` and `scanner` meet: the owner's live code, redeemed by the scanner (the real functions). */
export async function meet(env, owner, scanner) {
  const code = await call(env, owner, 'create_qr_token');
  await call(env, scanner, 'redeem_qr_token', { p_token: code.token });
}

/** The requester's rows of get_inbox that read Waiting. */
export async function waitingAsks(env, requester) {
  const inbox = await call(env, requester, 'get_inbox');
  return inbox.filter((r) => r.role === 'requester' && r.status === 'waiting');
}

/** Cancel every request of mine that reads Waiting (cancel_intro_request). Returns the ids. */
export async function cancelWaiting(env, requester) {
  const ids = (await waitingAsks(env, requester)).map((r) => r.id);
  for (const id of ids) await call(env, requester, 'cancel_intro_request', { p_request: id });
  return ids;
}

let pgModule = null;
function pg() {
  if (!pgModule) pgModule = createRequire(path.join(repoRoot, 'tests/backend/package.json'))('pg');
  return pgModule;
}

/** Run fn(client) as supabase_admin in one transaction with triggers off. */
export async function asAdmin(fn) {
  const url = localDbUrl();
  if (!url) throw new Error('no database URL from `supabase status`');
  const client = new (pg().Client)({ connectionString: url.replace('postgres:postgres@', 'supabase_admin:postgres@') });
  await client.connect();
  try {
    await client.query('begin');
    await client.query('set local session_replication_role = replica');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}

/**
 * Move requests (and their targets) back by `minutes`: every time column, so their order
 * and how long ago each step was stay as they were. `ids` limits it to those requests;
 * without it, every request `requesterId` made. Returns the number of requests moved.
 */
export async function ageRequests(requesterId, minutes, ids = null) {
  return asAdmin(async (db) => {
    const res = await db.query(
      `update public.intro_requests
          set created_at = created_at - make_interval(mins => $3),
              vouched_at = vouched_at - make_interval(mins => $3),
              closed_at = closed_at - make_interval(mins => $3)
        where requester_id = $1 and ($2::uuid[] is null or id = any($2::uuid[]))
        returning id`,
      [requesterId, ids, minutes],
    );
    const moved = res.rows.map((r) => r.id);
    await db.query(
      `update public.intro_targets
          set created_at = created_at - make_interval(mins => $2),
              answered_at = answered_at - make_interval(mins => $2),
              closed_at = closed_at - make_interval(mins => $2)
        where request_id = any($1::uuid[])`,
      [moved, minutes],
    );
    return moved.length;
  });
}

/**
 * Set each request's times so it was asked `minutesAgo` minutes ago, keeping the gaps
 * between its own steps (asked, vouched, answered, closed). [{ id, minutesAgo }].
 */
export async function setAskedAgo(list) {
  return asAdmin(async (db) => {
    for (const { id, minutesAgo } of list) {
      const { rows } = await db.query('select extract(epoch from now() - created_at) / 60 as age from public.intro_requests where id = $1', [id]);
      if (!rows.length) throw new Error(`no request ${id}`);
      const shift = minutesAgo - Number(rows[0].age);
      await db.query(
        `update public.intro_requests
            set created_at = created_at - make_interval(secs => $2::float8 * 60),
                vouched_at = vouched_at - make_interval(secs => $2::float8 * 60),
                closed_at = closed_at - make_interval(secs => $2::float8 * 60)
          where id = $1`,
        [id, shift],
      );
      await db.query(
        `update public.intro_targets
            set created_at = created_at - make_interval(secs => $2::float8 * 60),
                answered_at = answered_at - make_interval(secs => $2::float8 * 60),
                closed_at = closed_at - make_interval(secs => $2::float8 * 60)
          where request_id = $1`,
        [id, shift],
      );
    }
  });
}

/**
 * Agrim may ask `mutualId` again from the UI: his open requests to them are cancelled and
 * every request to them moves 13 hours back, past the 12-hour cooldown. get_ask_status
 * reports open requests and the cooldown even for a world that skips the limits (see the
 * brief 08 report), and the app draws what it reports, so the runs that ask the same person
 * twice call this in between. Returns the requests moved.
 */
export async function freeToAsk(env, requester, mutualId) {
  const open = (await waitingAsks(env, requester)).filter((r) => r.mutual.id === mutualId);
  for (const r of open) await call(env, requester, 'cancel_intro_request', { p_request: r.id });
  return asAdmin(async (db) => {
    const res = await db.query(
      `select id from public.intro_requests
        where requester_id = $1 and mutual_id = $2 and created_at > now() - interval '12 hours'`,
      [requester.userId, mutualId],
    );
    const ids = res.rows.map((r) => r.id);
    if (!ids.length) return 0;
    await db.query(
      `update public.intro_requests
          set created_at = created_at - interval '13 hours',
              vouched_at = vouched_at - interval '13 hours',
              closed_at = closed_at - interval '13 hours'
        where id = any($1::uuid[])`,
      [ids],
    );
    await db.query(
      `update public.intro_targets
          set created_at = created_at - interval '13 hours',
              answered_at = answered_at - interval '13 hours',
              closed_at = closed_at - interval '13 hours'
        where request_id = any($1::uuid[])`,
      [ids],
    );
    return ids.length;
  });
}

/** The ids of a world's accounts by first key: { agrim, sam, ... } from their emails. */
export async function worldIds(world) {
  return asAdmin(async (db) => {
    const res = await db.query("select id, split_part(email, '@', 1) as local from auth.users where email like $1", [`${world}.%@meshfolk.test`]);
    return Object.fromEntries(res.rows.map((r) => [r.local.slice(world.length + 1), r.id]));
  });
}
