// Edge Function `ai`: tags_from_bio, tags_from_ask, draft_intro, draft_vouch, bio_from_speech
// (fixes F5). suggest_asks, from version 1, always answers "unavailable".
// See core.ts for the rules. This file only does HTTP, the caller check and the tag list.
//
// Secrets (supabase/functions/.env locally, `supabase secrets set` when hosted):
//   OPENROUTER_API_KEY   unset: every action answers {"status": "unavailable"} and the app
//                        keeps its keyword results and plain text fields.
//   OPENROUTER_MODEL     a small fast model, e.g. "google/gemini-2.5-flash-lite".
//   OPENROUTER_BASE_URL  optional; defaults to OpenRouter. Tests point it at a local fake.
//
// Responses:
//   200 {"status":"ok","tags":[...]} | {"status":"ok","text":"..."}
//       | {"status":"ok","bio":"...","tags":[...]} | {"status":"unavailable"}
//   400 {"error":"invalid_input"}   401 {"error":"unauthenticated"}   405 {"error":"method_not_allowed"}
// "unavailable" also when the caller has not said yes to AI (profiles.ai_enabled), or a limit is
// reached. Before the profile exists, during onboarding, only tags_from_bio and bio_from_speech
// work, and only with "p_consent": true in the body. draft_vouch sends words of the person who
// asked, so they must have said yes too: "ask" must be their message exactly as get_inbox gave
// it. public.ai_allow_call decides all of it, before any model call.
// A body over LIMITS.body bytes is refused from its Content-Length, and a body without one is
// read only up to the limit.
// Nothing logs the ask, the sentence, the transcript, names, tags or model output (security
// requirement 13).

import { consentGiven, DEFAULT_BASE_URL, handle, LIMITS, parseRequest, TIMEOUT_MS } from './core.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
// The service role key is used only here, inside the Edge Function (security requirement 14),
// to read the caller's two hop tag list, which the app itself may never receive, and to ask
// whether a call may go ahead (public.ai_allow_call).
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  });
}

/** The signed-in caller's id, checked by Supabase Auth itself. null for anon keys and bad tokens. */
async function callerId(authorization: string | null): Promise<string | null> {
  if (!authorization?.startsWith('Bearer ')) return null;
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { authorization, apikey: ANON_KEY },
    });
    if (!response.ok) return null;
    const user = (await response.json()) as { id?: unknown };
    return typeof user.id === 'string' ? user.id : null;
  } catch {
    return null;
  }
}

/**
 * public.ai_allow_call: permission and limits. Counts the call if it may go ahead. false on any
 * failure. `ask`: the ask of a draft_vouch as it came, to find who wrote it.
 */
async function allowCall(userId: string, action: string, consent: boolean, ask: unknown): Promise<boolean> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ai_allow_call`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_ROLE_KEY,
      authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      p_user: userId,
      p_action: action,
      p_consent: consent,
      ...(action === 'draft_vouch' ? { p_ask: ask } : {}),
    }),
  });
  if (!response.ok) return false;
  return (await response.json()) === true;
}

/** The body as text, or null if it is longer than `limit` bytes. Stops reading at the limit. */
async function readCapped(req: Request, limit: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function networkTags(userId: string): Promise<string[]> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ai_network_tags`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_ROLE_KEY,
      authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_user: userId }),
  });
  if (!response.ok) throw new Error(`ai_network_tags ${response.status}`);
  const tags = (await response.json()) as unknown;
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const userId = await callerId(req.headers.get('authorization'));
  if (!userId) return json(401, { error: 'unauthenticated' });

  const declared = req.headers.get('content-length');
  if (declared !== null && !(Number(declared) <= LIMITS.body)) return json(400, { error: 'invalid_input' });
  const raw = await readCapped(req, LIMITS.body);
  if (raw === null) return json(400, { error: 'invalid_input' });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'invalid_input' });
  }
  const request = parseRequest(body);
  if (!request) return json(400, { error: 'invalid_input' });

  const result = await handle(request, {
    model: {
      apiKey: Deno.env.get('OPENROUTER_API_KEY') || undefined,
      model: Deno.env.get('OPENROUTER_MODEL') || undefined,
      baseUrl: Deno.env.get('OPENROUTER_BASE_URL') || DEFAULT_BASE_URL,
      fetch,
      timeoutMs: TIMEOUT_MS,
    },
    allowCall: () => allowCall(userId, request.action, consentGiven(body), (body as { ask?: unknown }).ask),
    networkTags: () => networkTags(userId),
  });
  return json(200, result);
});
