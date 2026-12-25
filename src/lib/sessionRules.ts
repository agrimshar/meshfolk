// When somebody is signed out, and what is only "no connection for now". Pure, so every row runs
// in unit tests; sessionKeeper.ts acts on it.
//
//   SIGNED IN --the token has run out, or the server does not take it--> RENEWING (one request, for all callers)
//   RENEWING  --new tokens-------------------------> SIGNED IN: the waiting calls go out
//   RENEWING  --the refresh token itself is refused-> SIGNED OUT
//   RENEWING  --anything else-----------------------> WAITING: nothing leaves, the app counts as offline
//   WAITING   --network, app in front, or a timer---> RENEWING
//   SIGNED IN, WAITING --Sign out, Delete account---> SIGNED OUT
//
// SIGNED OUT, or another person signed in: everything of the person before leaves the device
// (src/features/auth/forget.ts). Nothing else ever deletes what somebody wrote. Offline, a time limit,
// 5xx, 429, a login page of some Wi-Fi, a clock that is wrong: all of those are "anything else".

/** What the auth server answered when asked for new tokens; status 0: nothing. */
export type RenewalAnswer = { status: number; code?: string; message?: string; hasTokens?: boolean };

/** renewed: go on. refused: signed out. later: no connection for now. */
export type Renewal = 'renewed' | 'refused' | 'later';

/** What Supabase Auth calls a refresh token that will never work again. */
const REFUSALS: ReadonlySet<string> = new Set([
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_not_found',
  'session_expired',
  'user_not_found',
  'user_banned',
]);
/** The same in words, for a code that is new or missing. A token that is no token has only these. */
const REFUSED_WORDS = /^(invalid refresh token|refresh token is not valid)/i;

export function renewalOf({ status, code = '', message = '', hasTokens = false }: RenewalAnswer): Renewal {
  if (status >= 200 && status < 300 && hasTokens) return 'renewed';
  const definite = status >= 400 && status < 500 && status !== 408 && status !== 429;
  return definite && (REFUSALS.has(code) || REFUSED_WORDS.test(message)) ? 'refused' : 'later';
}

/**
 * The server did not take the token: 401 from the data calls and functions, whatever the phone's
 * clock says. Supabase Auth answers 403 for the same.
 */
export function wantsNewToken(status: number, toAuth: boolean): boolean {
  return status === 401 || (toAuth && status === 403);
}

const SOON_MS = 2 * 60 * 1000;
const OUT_MS = 10 * 1000;

/** soon: still good, but ask for a new one first. out: not to be used. Times by this phone's clock. */
export function tokenAge(expiresAt: number | undefined, now: number): 'good' | 'soon' | 'out' {
  const left = (expiresAt ?? 0) * 1000 - now;
  if (left > SOON_MS) return 'good';
  return left > OUT_MS ? 'soon' : 'out';
}

/**
 * When a token that has just arrived runs out by this phone's clock, in seconds. Only how long it
 * lives comes from the server (`iat` to `exp`), never its time of day: a phone that is minutes
 * slow or hours fast still renews once an hour.
 */
export function localExpiry(claims: { iat?: unknown; exp?: unknown } | null, now: number): number {
  const lives = typeof claims?.iat === 'number' && typeof claims.exp === 'number' ? claims.exp - claims.iat : 0;
  return Math.floor(now / 1000) + (lives > 0 ? lives : 3600);
}

/**
 * How long to leave the auth server alone after an answer that was no answer: 15 s, then 30. After
 * 429 (many phones behind one address) 30 to 60 s, or what the server asks for. Spread out, so that
 * a full room does not come back all at once.
 */
export function askAgainAfter(tries: number, status: number, retryAfter: string | null, random: number): number {
  if (status === 429) return Math.max(30_000, Math.min(Number(retryAfter) || 0, 300) * 1000) * (1 + random);
  return Math.round((tries > 1 ? 30_000 : 15_000) * (0.7 + 0.6 * random));
}

/** Whose things are on this device, and who is signed in now: must they go? */
export function mustForget(owner: string | null, person: string | null): boolean {
  return owner !== null && owner !== person;
}
