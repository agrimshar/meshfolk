// Keeps somebody signed in. The states and what moves between them: sessionRules.ts. src/lib/supabase.ts
// makes the one keeper and gives supabase-js its storage and its fetch.
//
// auth-js never renews a token here. By itself it takes a 429, a 409 or a slow answer for the end
// of the session, holds every caller up to 25 seconds while offline, and trusts the phone's clock. So it reads
// a session that never runs out (`storage`), which also opens the app at once, and the keeper sees
// to the token where it is used (`fetch`):
//
// - A token that has run out is renewed first, once for all calls that wait for it. One that the
//   server does not take (401) is renewed too, and the call made once more.
// - No new token to be had now: the call fails as "no connection", and `watch` says false until there
//   is one. src/lib/query.ts then counts the app as offline, so what waits to be sent waits. A data
//   call never answers 401 to somebody who is signed in.
// - A call never leaves with the app's public key in place of the person's token.
// - The refresh token is refused: the session leaves the storage, then `onEnded`.
//
// The session is saved as auth-js saves it, but `expires_at` goes by this phone's clock. An answer
// that was lost on the way costs nothing: Supabase Auth takes the refresh token before the newest once more.
import { claimsOf, storedSessionUser, userOfToken } from './cacheOwner';
import { askAgainAfter, localExpiry, type Renewal, renewalOf, tokenAge, wantsNewToken } from './sessionRules';
import type { TextStorage } from './slot';
import { noConnection } from './timeLimit';

type Session = { access_token: string; refresh_token: string; expires_at?: number };

/** 2100: what auth-js reads, so that it leaves the token alone. */
const NEVER = 4_102_444_800;
/** A token this young is not the reason for a 401: asking for another would change nothing. */
const YOUNG_MS = 60_000;

export type SessionKeeper = {
  /** For auth-js. */
  storage: TextStorage;
  /** For supabase-js: every call goes through it. */
  fetch: typeof fetch;
  /** Who is signed in on this device: no network. Throws when the phone cannot open the session now. */
  person: () => Promise<string | null>;
  /** Resolves when the stored token can be used, or nobody is signed in. Rejects: no connection for now. */
  renewed: () => Promise<void>;
  /** A call says that the session is over: only the auth server knows. Never rejects. */
  check: () => Promise<void>;
  /** The network is back, or the app in front: do not wait for the timer. */
  wake: () => void;
  /** Can calls be made, as far as the session goes? Only changes are told. */
  watch: (listener: (usable: boolean) => void) => () => void;
};

export function createSessionKeeper(options: {
  url: string;
  anonKey: string;
  /** Where auth-js keeps the session in the storage. */
  sessionKey: string;
  storage: TextStorage;
  /** The network, with a time limit (timeLimit.ts). */
  network: typeof fetch;
  onEnded: () => void;
  /** The token in use, each time it is another one: live updates need it too. */
  onToken: (token: string) => void;
}): SessionKeeper {
  const { url, anonKey, sessionKey, storage, network, onEnded, onToken } = options;

  // ── The stored session, one step at a time ────────────────────────────────────────────────
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(step: () => Promise<T>): Promise<T> {
    const next = last.then(step, step);
    last = next.catch(() => undefined);
    return next;
  }
  const stored = () => inTurn(async () => sessionIn(await storage.getItem(sessionKey)));
  /** Only while this refresh token is the stored one: a sign-out or another tab may have come first. */
  const whileStored = (refreshToken: string, step: () => Promise<void>) =>
    inTurn(async () => {
      if (sessionIn(await storage.getItem(sessionKey))?.refresh_token !== refreshToken) return false;
      await step();
      return true;
    });
  const save = (session: Session) => storage.setItem(sessionKey, JSON.stringify(session));
  const expiry = (token: string) => localExpiry(claimsOf(token), Date.now());

  // ── Waiting ─────────────────────────────────────────────────────────────────────────────
  let usable = true;
  const watchers = new Set<(usable: boolean) => void>();
  let tries = 0;
  /** Set while the auth server is left alone. */
  let quiet: ReturnType<typeof setTimeout> | null = null;

  function setUsable(next: boolean) {
    if (usable === next) return;
    usable = next;
    watchers.forEach((tell) => tell(next));
  }
  function endQuiet() {
    if (quiet) clearTimeout(quiet);
    quiet = null;
  }
  function wake() {
    endQuiet();
    if (!usable) void retry();
  }
  async function retry() {
    const session = await stored().catch(() => null);
    if (!session || (await renew(session.access_token)) !== 'later') setUsable(true);
  }

  // ── Renewing ────────────────────────────────────────────────────────────────────────────
  let running: Promise<Renewal> | null = null;
  let young = { token: '', at: 0 };

  /** `token` cannot be used, or not for long: get the next one, once for everybody who asks. */
  function renew(token: string): Promise<Renewal> {
    running ??= run(token)
      .catch((): Renewal => later(0, null))
      .finally(() => {
        running = null;
      });
    return running;
  }

  async function run(token: string): Promise<Renewal> {
    const session = await stored();
    if (!session) return 'refused';
    // Another tab was first, or this call had left before the last renewal.
    if (session.access_token !== token) return 'renewed';
    if (young.token === token && Math.abs(Date.now() - young.at) < YOUNG_MS) return 'renewed';
    if (quiet) return 'later';

    const used = session.refresh_token;
    const answer = await ask(used);
    if (answer.meaning === 'renewed') {
      const next = answer.session;
      await whileStored(used, () => save({ ...next, expires_at: expiry(next.access_token) }));
      young = { token: next.access_token, at: Date.now() };
      tries = 0;
      endQuiet();
      setUsable(true);
      return (await stored()) ? 'renewed' : 'refused';
    }
    if (answer.meaning === 'later') return later(answer.status, answer.retryAfter);
    const ended = await whileStored(used, () => storage.removeItem(sessionKey));
    if (ended) onEnded();
    return ended || !(await stored()) ? 'refused' : 'renewed';
  }

  function later(status: number, retryAfter: string | null): Renewal {
    tries += 1;
    endQuiet();
    quiet = setTimeout(wake, askAgainAfter(tries, status, retryAfter, Math.random()));
    return 'later';
  }

  async function ask(
    refreshToken: string,
  ): Promise<{ meaning: 'renewed'; session: Session } | { meaning: 'refused' | 'later'; status: number; retryAfter: string | null }> {
    let answer: Response;
    try {
      answer = await network(`${url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json;charset=UTF-8',
          // The version auth-js speaks: errors come as { code, message }.
          'X-Supabase-Api-Version': '2024-01-01',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    } catch {
      return { meaning: 'later', status: 0, retryAfter: null };
    }
    const body = (await answer.json().catch(() => null)) as Record<string, unknown> | null;
    const session = asSession(body);
    const text = (...values: unknown[]) => values.find((value) => typeof value === 'string') as string | undefined;
    const meaning = renewalOf({
      status: answer.status,
      code: text(body?.code, body?.error_code),
      message: text(body?.message, body?.msg),
      hasTokens: session !== null,
    });
    if (meaning === 'renewed') return { meaning, session: session as Session };
    return { meaning, status: answer.status, retryAfter: answer.headers.get('Retry-After') };
  }

  // ── The calls ───────────────────────────────────────────────────────────────────────────
  let shown = '';
  const tokenOf = async (person: string) => {
    const session = await stored();
    return session && userOfToken(session.access_token) === person ? session.access_token : null;
  };

  /** The token this call may use now. The one it came with, if the person is gone meanwhile. */
  async function goodToken(session: Session, person: string): Promise<string> {
    const age = tokenAge(session.expires_at, Date.now());
    if (age === 'good') return session.access_token;
    if ((await renew(session.access_token)) === 'later' && age === 'out') {
      setUsable(false);
      throw noConnection('No new token now');
    }
    return (await tokenOf(person)) ?? session.access_token;
  }

  const keptFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const given = headers.get('Authorization')?.replace(/^Bearer /i, '') ?? '';
    const person = userOfToken(given);
    const toAuth = String(input).startsWith(`${url}/auth/v1/`);
    // Signing in goes with the public key. Nothing else does while somebody is signed in.
    if (toAuth && !person) return network(input, init);
    const session = await stored();
    if (session && !person) throw noConnection('Signed in, but the call has no token');
    if (!session || !person || person !== userOfToken(session.access_token)) return network(input, init);
    const send = (token: string) => {
      headers.set('Authorization', `Bearer ${token}`);
      if (token !== shown) onToken((shown = token));
      return network(input, { ...init, headers });
    };

    const token = await goodToken(session, person);
    const answer = await send(token);
    if (!wantsNewToken(answer.status, toAuth)) return answer;
    if ((await renew(token)) === 'later') {
      setUsable(false);
      throw noConnection('No new token now');
    }
    const next = await tokenOf(person);
    if (!next) return answer;
    const again = next === token ? answer : await send(next);
    // Not even a new one: the fault is not in this session.
    if (again.status === 401 && !toAuth) throw noConnection('The server takes no token now');
    return again;
  };

  return {
    storage: {
      getItem: (key) =>
        key === sessionKey
          ? inTurn(async () => {
              const raw = await storage.getItem(key);
              const session = sessionIn(raw);
              return session ? JSON.stringify({ ...session, expires_at: NEVER }) : raw;
            })
          : storage.getItem(key),
      setItem: (key, value) => {
        const next = key === sessionKey ? sessionIn(value) : null;
        if (!next) return storage.setItem(key, value);
        return inTurn(async () => {
          const before = sessionIn(await storage.getItem(key).catch(() => null));
          const same = before?.access_token === next.access_token;
          await save({ ...next, expires_at: same ? before.expires_at : expiry(next.access_token) });
          if (same) return;
          // Just signed in.
          endQuiet();
          setUsable(true);
        });
      },
      removeItem: (key) => {
        if (key !== sessionKey) return storage.removeItem(key);
        // Signed out: nothing waits for a token any more.
        endQuiet();
        setUsable(true);
        return inTurn(() => storage.removeItem(key));
      },
    },
    fetch: keptFetch,
    person: () => inTurn(async () => storedSessionUser(await storage.getItem(sessionKey))),
    async renewed() {
      const session = await stored();
      if (!session || tokenAge(session.expires_at, Date.now()) !== 'out') return;
      if ((await renew(session.access_token)) !== 'later') return;
      setUsable(false);
      throw noConnection('No new token now');
    },
    async check() {
      try {
        const session = await stored();
        if (session) await renew(session.access_token);
        else onEnded();
      } catch {
        // The phone cannot open the session now: nobody knows, so nothing ends.
      }
    },
    wake,
    watch(listener) {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },
  };
}

/** A stored session, with everything else in it untouched; null when it is none. */
function sessionIn(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    return asSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

function asSession(value: unknown): Session | null {
  const session = value as Partial<Session> | null;
  return typeof session?.access_token === 'string' && typeof session.refresh_token === 'string' ? (session as Session) : null;
}
