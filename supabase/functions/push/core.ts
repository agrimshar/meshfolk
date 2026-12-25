// The `push` Edge Function's logic, with no Deno APIs, so the backend tests can load it directly
// (tests/backend/push.test.ts). index.ts wires it to Deno and the database.
//
// Expo's push API (docs.expo.dev/push-notifications/sending-notifications, read 2026-12-24):
// at most 100 messages a request; HTTP 200 means accepted, with one ticket per message in the
// same order; 429 and 5xx mean try again later; receipts are ready 15 minutes later and kept for
// 24 hours. Delivery is at least once: a request that times out may have been accepted.
//
// Nothing here logs. The tally holds counts and Expo's error codes, never a token, an id or words.

export const DEFAULT_BASE_URL = 'https://exp.host/--/api/v2/push';

export const LIMITS = {
  /** Messages in one request (Expo's own limit). */
  chunk: 100,
  /** Tickets in one receipts request (Expo allows 1,000; its own SDK asks for 300). */
  receipts: 300,
  /** One request to Expo. */
  timeoutMs: 10_000,
  /** Start no new batch after this. The database waits 30 s for the function. */
  runMs: 20_000,
  /** Start no request for a claimed batch after this. The claim itself lasts 2 minutes. */
  claimMs: 60_000,
} as const;

/** One claimed row, from public.push_claim. The words are fixed lines from private.push_kinds. */
export interface QueuedPush {
  id: number;
  to: string;
  kind: string;
  body: string;
  path: string;
  /** Seconds that Apple and Google may hold it for a phone that is off. */
  ttl: number;
}

/** For public.push_done. `wait`: seconds that Expo asked for (Retry-After). */
export type PushResult =
  | { id: number; outcome: 'sent'; ticket: string | null }
  | { id: number; outcome: 'retry'; wait?: number }
  | { id: number; outcome: 'drop' }
  | { id: number; outcome: 'dead' };

export interface ReceiptResult {
  /** Read: nothing more to ask. */
  done: string[];
  /** DeviceNotRegistered: the phone's token goes. */
  dead: string[];
}

export interface Tally {
  sent: number;
  retry: number;
  drop: number;
  dead: number;
  receipts: number;
  errors: Record<string, number>;
}

export interface Expo {
  baseUrl: string;
  /** Only when "enhanced push security" is on for the Expo project. */
  accessToken: string | undefined;
  fetch: typeof fetch;
  timeoutMs: number;
}

export interface Deps {
  expo: Expo;
  now: () => number;
  claim: () => Promise<{ claim: string; more: boolean; messages: QueuedPush[] }>;
  done: (claim: string, results: PushResult[]) => Promise<void>;
  claimReceipts: () => Promise<string[]>;
  receiptsDone: (result: ReceiptResult) => Promise<void>;
}

// ---------------------------------------------------------------------------
// The shared secret
// ---------------------------------------------------------------------------

/** Compares digests, all 32 bytes every time, so the time taken says nothing. No secret set: false. */
export async function sameSecret(given: string | null, expected: string | undefined): Promise<boolean> {
  if (!given || !expected) return false;
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}

// ---------------------------------------------------------------------------
// Talking to Expo
// ---------------------------------------------------------------------------

/** What the phone gets. No title: both systems then show the app's name over the line. */
export function messageFor(push: QueuedPush) {
  return {
    to: push.to,
    body: push.body,
    data: { kind: push.kind, path: push.path },
    sound: 'default',
    priority: 'high',
    ttl: push.ttl,
    // A chat's new push replaces its last one on the lock screen (iOS, then Android).
    ...(push.kind === 'message' ? { collapseId: push.path, tag: push.path } : {}),
  };
}

type Reply = { kind: 'ok'; data: unknown } | { kind: 'later'; wait: number | undefined; code: string } | { kind: 'refused' };

/** Retry-After: seconds, or a date. An hour at most, which is also the longest push_done waits. */
function retryAfter(header: string | null, now: number): number | undefined {
  if (!header) return undefined;
  const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - now) / 1000);
  return seconds > 0 ? Math.min(seconds, 3600) : undefined;
}

async function post(expo: Expo, path: 'send' | 'getReceipts', body: unknown): Promise<Reply> {
  let response: Response;
  try {
    response = await expo.fetch(`${expo.baseUrl.replace(/\/+$/, '')}/${path}`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(expo.accessToken ? { authorization: `Bearer ${expo.accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(expo.timeoutMs),
    });
  } catch {
    return { kind: 'later', wait: undefined, code: 'network' };
  }
  // The status decides. A body that is no JSON, or breaks off, counts as empty: after a 200 the
  // pushes are on their way, and another try would send them twice.
  const json = (await response.json().catch(() => null)) as { data?: unknown; errors?: { code?: unknown }[] } | null;
  if (response.ok) return { kind: 'ok', data: json?.data };
  const { status } = response;
  // A missing or old access token: the owner can put it right while the pushes wait.
  const unauthorized = status === 401 || status === 403 || errorCodes(json).includes('UNAUTHORIZED');
  if (unauthorized || status === 408 || status === 429 || status >= 500) {
    return { kind: 'later', wait: retryAfter(response.headers.get('retry-after'), Date.now()), code: `http_${status}` };
  }
  return { kind: 'refused' };
}

function errorCodes(json: { errors?: { code?: unknown }[] } | null): unknown[] {
  return Array.isArray(json?.errors) ? json.errors.map((e) => e?.code) : [];
}

interface Status {
  status?: unknown;
  id?: unknown;
  details?: { error?: unknown };
}

/** The error code of a ticket or receipt, safe to count: a plain word, or 'other'. null: no error. */
function errorOf(item: unknown): string | null {
  const status = item as Status | null | undefined;
  if (status?.status !== 'error') return null;
  const code = status.details?.error;
  return typeof code === 'string' && /^[A-Za-z_]{1,40}$/.test(code) ? code : 'other';
}

function count(errors: Tally['errors'], code: string) {
  errors[code] = (errors[code] ?? 0) + 1;
}

/** One ticket. No ticket for an accepted message: sent, with no receipt to read. */
function resultFor(id: number, ticket: unknown, errors: Tally['errors']): PushResult {
  const error = errorOf(ticket);
  if (error === null) {
    const ticketId = (ticket as Status | null | undefined)?.id;
    return { id, outcome: 'sent', ticket: typeof ticketId === 'string' ? ticketId : null };
  }
  count(errors, error);
  if (error === 'DeviceNotRegistered') return { id, outcome: 'dead' };
  return { id, outcome: error === 'MessageRateExceeded' ? 'retry' : 'drop' };
}

/** Sends pushes, 100 a request, and says what became of each. After `until`, the rest wait. */
export async function sendPushes(
  pushes: QueuedPush[],
  expo: Expo,
  errors: Tally['errors'] = {},
  until = Infinity,
): Promise<PushResult[]> {
  if (pushes.length > LIMITS.chunk) {
    const rest = pushes.slice(LIMITS.chunk);
    const first = await sendPushes(pushes.slice(0, LIMITS.chunk), expo, errors, until);
    return [...first, ...(await sendPushes(rest, expo, errors, until))];
  }
  if (Date.now() >= until) return pushes.map(({ id }) => ({ id, outcome: 'retry' as const }));

  const reply = await post(expo, 'send', pushes.map(messageFor));
  if (reply.kind === 'ok') {
    // One message can come back as one ticket instead of a list.
    const tickets: unknown[] = Array.isArray(reply.data) ? reply.data : [reply.data];
    return pushes.map(({ id }, i) => resultFor(id, tickets[i], errors));
  }
  if (reply.kind === 'later') {
    count(errors, reply.code);
    return pushes.map(({ id }) => ({ id, outcome: 'retry' as const, ...(reply.wait ? { wait: reply.wait } : {}) }));
  }
  // Refused as a whole. One bad token (another Expo project's, say) must not stop the others.
  if (pushes.length === 1) {
    count(errors, 'refused');
    return [{ id: pushes[0]!.id, outcome: 'drop' }];
  }
  const middle = pushes.length >> 1;
  const first = await sendPushes(pushes.slice(0, middle), expo, errors, until);
  return [...first, ...(await sendPushes(pushes.slice(middle), expo, errors, until))];
}

/** Reads receipts. A ticket with no receipt yet is in neither list: it is asked again later. */
export async function readReceipts(tickets: string[], expo: Expo, errors: Tally['errors'] = {}): Promise<ReceiptResult> {
  const result: ReceiptResult = { done: [], dead: [] };
  const reply = await post(expo, 'getReceipts', { ids: tickets });
  if (reply.kind !== 'ok') {
    count(errors, reply.kind === 'later' ? reply.code : 'refused');
    return result;
  }
  const receipts = (typeof reply.data === 'object' && reply.data !== null ? reply.data : {}) as Record<string, unknown>;
  for (const ticket of tickets) {
    if (!Object.hasOwn(receipts, ticket)) continue;
    const error = errorOf(receipts[ticket]);
    if (error) count(errors, error);
    (error === 'DeviceNotRegistered' ? result.dead : result.done).push(ticket);
  }
  return result;
}

// ---------------------------------------------------------------------------
// One run
// ---------------------------------------------------------------------------

/** Sends what is due, then reads the receipts that are due. Stops at the first sign of trouble. */
export async function run(deps: Deps): Promise<Tally> {
  const tally: Tally = { sent: 0, retry: 0, drop: 0, dead: 0, receipts: 0, errors: {} };
  const until = deps.now() + LIMITS.runMs;

  for (let more = true; more && tally.retry === 0 && deps.now() < until; ) {
    const batch = await deps.claim();
    more = batch.more;
    if (batch.messages.length === 0) continue;
    const results = await sendPushes(batch.messages, deps.expo, tally.errors, deps.now() + LIMITS.claimMs);
    await deps.done(batch.claim, results);
    for (const { outcome } of results) tally[outcome] += 1;
  }

  for (let more = true; more && deps.now() < until; ) {
    const tickets = await deps.claimReceipts();
    more = tickets.length === LIMITS.receipts;
    if (tickets.length === 0) continue;
    const result = await readReceipts(tickets, deps.expo, tally.errors);
    const read = result.done.length + result.dead.length;
    if (read === 0) break;
    await deps.receiptsDone(result);
    tally.receipts += read;
  }
  return tally;
}
