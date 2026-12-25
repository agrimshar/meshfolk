// The crash log: the last 20 unexpected failures, kept on this device only.
//
// One entry holds a code, where it was caught, the route's pattern ("/chat/[id]"), the release
// and the time. Never a name, a tag, message text, an id or a token: the error's own message is
// not kept, because it can hold any of them. Signing out clears the log with everything else
// (the Privacy Policy says so).
//
//   report(error, 'query')     write one failure down; the same error object counts once
//   supportDetails()           all of it as text, for the person to send to support (Help)
//
// Fed by the error screens (src/shell/ErrorScreen.tsx), the query and mutation caches and the
// saved queue (src/lib/query.ts), and describeError() for the calls that use neither.
// Pure: src/shell/startCrashLog.ts gives it the storage and the release.
import { isApiError } from './api';
import { createSlot, type TextStorage } from './slot';

export type FailureWhere = 'screen' | 'query' | 'mutation' | 'action' | 'storage';

export type Failure = {
  /** "TypeError", "unknown 503", "refused 400 ask_paused". */
  code: string;
  where: FailureWhere;
  /** A route pattern, never a path: "/chat/[id]". */
  route: string;
  /** "1.1.0", with the first part of the update's id when one runs: "1.1.0+3f2a91bc". */
  release: string;
  /** ISO time. */
  at: string;
};

export const REPORTS_KEY = 'meshfolk-failures';
const KEEP = 20;

let log: Failure[] = [];
let route = '/';
let release = 'unknown';
let slot = createSlot(null, REPORTS_KEY);
let seen = new WeakSet<object>();

/** What went wrong, in words that cannot hold anything a person wrote. */
export function failureCode(error: unknown): string {
  if (isApiError(error)) {
    return [error.code, error.status, serverCode(error.cause)].filter(Boolean).join(' ');
  }
  const code = (error as { code?: unknown } | null | undefined)?.code;
  if (typeof code === 'string' && SNAKE.test(code)) return code;
  return error instanceof Error && JS_ERRORS.has(error.name) ? error.name : 'unknown';
}

const JS_ERRORS = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'QuotaExceededError']);
const SNAKE = /^[a-z]{2,20}(_[a-z]{2,20}){0,6}$/;

/**
 * The server's own code: one of our functions' ("ask_paused"), else Postgres or PostgREST's
 * ("23505", "PGRST202"). Any other message is left out: it can quote a value.
 */
function serverCode(cause: unknown): string | undefined {
  const { message, code } = (cause ?? {}) as { message?: unknown; code?: unknown };
  if (typeof message === 'string' && message.includes('_') && SNAKE.test(message)) return message;
  return typeof code === 'string' && /^([0-9A-Z]{5}|PGRST\d{3})$/.test(code) ? code : undefined;
}

/**
 * The pattern of the open route, from Expo Router's segments (["(tabs)", "chat", "[id]"]).
 * Segments are file names, not values; one that still looks like a value is masked.
 */
export function routePattern(segments: readonly string[]): string {
  const parts = segments
    .filter((s) => !/^\(.*\)$/.test(s))
    .map((s) => (/^\[.*\]$/.test(s) || /^\+?[a-z-]{1,20}$/.test(s) ? s : '[id]'));
  return `/${parts.join('/')}`;
}

/** The root layout says which route is open (app/_layout.tsx). */
export function noteRoute(segments: readonly string[]): void {
  route = routePattern(segments);
}

/** Read the kept entries back and keep new ones. Call once at start. */
export async function startReports(options: { storage: TextStorage | null; release: string }): Promise<void> {
  release = options.release;
  slot = createSlot(options.storage, REPORTS_KEY);
  try {
    const kept = JSON.parse((await slot.read()) ?? '[]') as unknown;
    if (Array.isArray(kept)) log = [...(kept as Failure[]), ...log].slice(-KEEP);
  } catch {
    // Unreadable: start a new log.
  }
  if (log.length > 0) save();
}

function save(): void {
  void slot.write(() => (log.length > 0 ? JSON.stringify(log) : null)).catch(() => undefined);
}

/** Sign out (clearQueryCache in src/lib/query.ts). */
export function forgetReports(): void {
  log = [];
  save();
}

/** What "Copy details" copies: the code, the route and the release, nothing else. */
export function failureDetails(error: unknown): string {
  return `${failureCode(error)}\n${route}\n${release}`;
}

/** Write one failure down. The same error object counts once, however often it is reported. */
export function report(error: unknown, where: FailureWhere): void {
  if (error !== null && typeof error === 'object') {
    if (seen.has(error)) return;
    seen.add(error);
  }
  const failure: Failure = { code: failureCode(error), where, route, release, at: new Date().toISOString() };
  // The same failure over and over (storage is full) keeps one entry, with the last time.
  const last = log.at(-1);
  const again = last?.code === failure.code && last.where === where && last.route === route;
  log = [...(again ? log.slice(0, -1) : log), failure].slice(-KEEP);
  save();
}

/** The kept entries, oldest first. */
export function recentFailures(): readonly Failure[] {
  return log;
}

/**
 * What "Copy details for support" copies: the release that runs now, then the kept entries, the newest
 * first, one on a line. "2026-12-24 18:05 UTC, query, refused 400 ask_paused, /chat/[id], 2.0.0".
 */
export function supportDetails(): string {
  const lines = log.map(({ at, where, code, route: open, release: ran }) =>
    [`${at.slice(0, 16).replace('T', ' ')} UTC`, where, code, open, ran].join(', '),
  );
  return [`meshfolk ${release}`, ...(lines.length > 0 ? lines.reverse() : ['Nothing went wrong lately.'])].join('\n');
}

/** Unit tests only: forget everything. */
export function resetReports(): void {
  log = [];
  route = '/';
  release = 'unknown';
  slot = createSlot(null, REPORTS_KEY);
  seen = new WeakSet();
}
