// Test world: real users on the local stack, each with its own signed-in client and the
// app's contract (createApi) on top. Every test file makes fresh users, so rate limits and
// state never leak between files.
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { expect } from 'vitest';
import { ApiError, createApi, type MeshfolkApi, type MeshfolkClient } from '../../../src/lib/api.ts';
import type { Database } from '../../../src/lib/database.types.ts';
import type { ApiErrorCode } from '../../../src/lib/api.types.ts';
import { env } from './env.ts';

export interface TestUser {
  id: string;
  name: string;
  email: string;
  password: string;
  client: MeshfolkClient;
  api: MeshfolkApi;
}

const clients: SupabaseClient[] = [];

function newClient(): MeshfolkClient {
  const client = createClient<Database>(env.apiUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 50 } },
  });
  clients.push(client);
  return client;
}

/** A client with no session: the signed-out caller. */
export function signedOut(): { client: MeshfolkClient; api: MeshfolkApi } {
  const client = newClient();
  return { client, api: createApi(client) };
}

let admin: SupabaseClient | undefined;
function adminClient(): SupabaseClient {
  admin ??= createClient(env.apiUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

/** Sign in again as an existing user, as on a second device. */
export async function signIn(email: string, password: string): Promise<{ client: MeshfolkClient; api: MeshfolkApi }> {
  const client = newClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { client, api: createApi(client) };
}

export interface NewUserOptions {
  bio?: string;
  tags?: string[];
  /** false: signed up but onboarding not finished (no profile row). */
  onboard?: boolean;
  /**
   * true: the asking limits apply (fixes F24). By default a test user skips them
   * (private.ask_limit_exempt), so the older tests can ask one person many times.
   */
  askLimits?: boolean;
}

export async function createUser(name: string, options: NewUserOptions = {}): Promise<TestUser> {
  const email = `${name.toLowerCase()}.${randomBytes(5).toString('hex')}@meshfolk.test`;
  const password = randomBytes(12).toString('base64url');
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error('no user');
  const { client, api } = await signIn(email, password);
  if (options.onboard !== false) {
    await api.updateProfile({ first_name: name, bio: options.bio, tags: options.tags ?? [] });
    if (!options.askLimits) {
      await sql('insert into private.ask_limit_exempt (user_id) values ($1)', [data.user.id]);
    }
  }
  return { id: data.user.id, name, email, password, client, api };
}

/** The Done-means cast. Sam knows design, Priya has fundraising experience. */
export async function createCast() {
  const agrim = await createUser('Agrim', {
    bio: 'Help with data pipelines, and honest feedback on hackathon projects.',
    tags: ['data-engineering', 'hackathons', 'python'],
  });
  const sam = await createUser('Sam', {
    bio: 'Product designer. Happy to look at a landing page.',
    tags: ['product-design', 'branding', 'figma'],
  });
  const priya = await createUser('Priya', {
    bio: "Raised two seed rounds, knows Toronto's angel investors.",
    tags: ['fundraising', 'angel-investing', 'startups'],
  });
  return { agrim, sam, priya };
}

/** In person: `owner` shows a code, `scanner` scans it. */
export async function meet(owner: TestUser, scanner: TestUser) {
  const { token } = await owner.api.createQrToken();
  return scanner.api.redeemQrToken(token);
}

/** Journey 2 up to the accept. Returns the request and the group chat. */
export async function introduce(requester: TestUser, mutual: TestUser, target: TestUser, tags: string[] = []) {
  const requestId = await requester.api.createIntroRequest({
    mutual_id: mutual.id,
    message: `Hi ${mutual.name}, would you introduce me to someone you trust?`,
    tags,
  });
  await mutual.api.submitVouch({ request_id: requestId, targets: [{ target_id: target.id, note: `${requester.name} is sharp and easy to work with.` }] });
  const { conversation_id } = await target.api.respondToIntro(requestId, true);
  return { requestId, conversationId: conversation_id as string };
}

export async function expectApiError(promise: Promise<unknown>, code: ApiErrorCode) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error, `expected ApiError(${code})`).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe(code);
}

export function uuid(): string {
  return randomUUID();
}

// ---------------------------------------------------------------------------
// Database access for setup and inspection (never used to call the API)
// ---------------------------------------------------------------------------

const pool = new pg.Pool({ connectionString: env.dbUrl, max: 3 });
const adminPool = new pg.Pool({ connectionString: env.adminDbUrl, max: 2 });

/** Run SQL as postgres (owner). */
export async function sql<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) {
  const result = await pool.query<T>(text, params);
  return result.rows;
}

/** Run SQL with triggers off for this one statement (moving timestamps back in time). */
export async function sqlNoTriggers(text: string, params: unknown[] = []) {
  const conn = await adminPool.connect();
  try {
    await conn.query('begin');
    await conn.query('set local session_replication_role = replica');
    const result = await conn.query(text, params);
    await conn.query('commit');
    return result.rows;
  } catch (error) {
    await conn.query('rollback');
    throw error;
  } finally {
    conn.release();
  }
}

/** Make a request and its introductions look `days` older (expiry tests). */
export async function ageRequest(requestId: string, days: number) {
  await sqlNoTriggers(
    `update public.intro_requests
        set created_at = created_at - $2::float8 * interval '1 day',
            vouched_at = vouched_at - $2::float8 * interval '1 day',
            closed_at = closed_at - $2::float8 * interval '1 day',
            cancelled_at = cancelled_at - $2::float8 * interval '1 day'
      where id = $1`,
    [requestId, days],
  );
  await sqlNoTriggers(
    `update public.intro_targets
        set created_at = created_at - $2::float8 * interval '1 day',
            answered_at = answered_at - $2::float8 * interval '1 day',
            closed_at = closed_at - $2::float8 * interval '1 day',
            requester_closed_at = requester_closed_at - $2::float8 * interval '1 day'
      where request_id = $1`,
    [requestId, days],
  );
}

export async function closeWorld() {
  await Promise.all(clients.map((c) => c.removeAllChannels()));
  for (const c of clients) c.realtime.disconnect();
  clients.length = 0;
  await pool.end();
  await adminPool.end();
}

/**
 * Realtime needs a while after the stack (or a db reset) restarts before it delivers
 * postgres_changes: its cluster settles and it starts the replication stream on the first
 * subscription. Timed tests call this first, so they measure the steady state the app sees,
 * not that one-time start. Retries with a fresh subscription for up to 90 seconds.
 */
export async function warmRealtime() {
  const owner = await createUser('Warm');
  for (let attempt = 0; attempt < 9; attempt += 1) {
    let heard = false;
    const stop = await owner.api.realtime.onNotification(() => {
      heard = true;
    });
    await meet(owner, await createUser('Up'));
    try {
      await waitFor(() => (heard ? true : undefined), 10_000);
      await stop();
      return;
    } catch {
      await stop();
    }
  }
  throw new Error('Realtime delivered nothing in 90 seconds');
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Wait until `check` returns a value (not undefined), or fail after `timeoutMs`. */
export async function waitFor<T>(check: () => T | undefined, timeoutMs = 5000, stepMs = 20): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value !== undefined) return value;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out after ${timeoutMs} ms`);
    await sleep(stepMs);
  }
}
