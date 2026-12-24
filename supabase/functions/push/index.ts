// Edge Function `push`: sends what waits in private.push_outbox to Expo's push service, and reads
// Expo's receipts. See core.ts for the rules and supabase/migrations/20261224000400_push.sql for
// the queue. This file only does HTTP, the secret and the database calls.
//
// Called by the database, never by the app: private.push_wake (pg_net) after an insert, and
// private.push_sweep every minute while something is due. The caller proves itself with the
// shared secret in `x-push-secret`, so verify_jwt is off for this function (config.toml).
//
// Secrets (supabase/functions/.env locally, `supabase secrets set` when hosted):
//   PUSH_SECRET         the same value as `push_secret` in Vault. Unset: every call is refused.
//   EXPO_ACCESS_TOKEN   optional: only with "enhanced push security" on in the Expo project.
//   EXPO_PUSH_BASE_URL  optional; defaults to Expo. Tests point it at a local fake.
//
// Responses:
//   200 {"sent":1,"retry":0,"drop":0,"dead":0,"receipts":0,"errors":{}}   counts only
//   401 {"error":"unauthenticated"}   405 {"error":"method_not_allowed"}   500 {"error":"unavailable"}
// The log line of a run is that same body.

import { DEFAULT_BASE_URL, type Deps, LIMITS, run, sameSecret } from './core.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
// Used only here, inside the Edge Function (security requirement 14), for the four push_ functions.
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** One database function. `tries`: for the reports, which are safe to repeat. */
async function rpc<T>(name: string, args: Record<string, unknown>, tries = 1): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: SERVICE_ROLE_KEY,
          authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`${name} ${response.status}`);
      }
      return (response.status === 204 ? undefined : await response.json()) as T;
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
}

const deps: Deps = {
  expo: {
    baseUrl: Deno.env.get('EXPO_PUSH_BASE_URL') || DEFAULT_BASE_URL,
    accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') || undefined,
    fetch,
    timeoutMs: LIMITS.timeoutMs,
  },
  now: Date.now,
  claim: () => rpc('push_claim', { p_limit: LIMITS.chunk }),
  done: (claim, results) => rpc('push_done', { p_claim: claim, p_results: results }, 3),
  claimReceipts: () => rpc('push_receipts_claim', { p_limit: LIMITS.receipts }),
  receiptsDone: ({ done, dead }) => rpc('push_receipts_done', { p_done: done, p_dead: dead }, 3),
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!(await sameSecret(req.headers.get('x-push-secret'), Deno.env.get('PUSH_SECRET')))) {
    return json(401, { error: 'unauthenticated' });
  }
  try {
    const tally = await run(deps);
    if (Object.values(tally).some((n) => typeof n === 'number' && n > 0)) console.log(JSON.stringify(tally));
    return json(200, tally);
  } catch (error) {
    // Our own message: a function's name and a status, or a time-out.
    console.error(`push: ${error instanceof Error ? error.message : 'failed'}`);
    return json(500, { error: 'unavailable' });
  }
});
