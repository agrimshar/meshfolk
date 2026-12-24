// The keeper against the real supabase-js: a phone is a Map, the server is a function, the clock
// is ours. What an answer means has its own table (sessionRules.test.ts); here is what follows.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSessionKeeper, type SessionKeeper } from './sessionKeeper';
import { withTimeLimit } from './timeLimit';

const URL_ = 'http://auth.test';
const KEY = 'sb-auth-auth-token';
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-12-24T10:00:00Z');

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const claims = (token: string) => JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as { sub: string; exp: number; n: number };
const ANON = `x.${encode({ role: 'anon' })}.x`;

/** The server has the right time. The phone's clock is Date.now(). */
const server = {
  ahead: 0,
  now: () => Date.now() + server.ahead,
  made: 0,
  /** The refresh tokens that work, and whose they are. */
  live: new Map<string, string>(),
  /** Stands in for the auth server's answer to a renewal. */
  renewal: null as null | (() => Response | Promise<Response>),
  offline: false,
  calls: [] as string[],
  renewals: 0,
};

function newTokens(person: string) {
  server.made += 1;
  const iat = Math.floor(server.now() / SECOND);
  const refresh_token = `${person}-refresh-${server.made}`;
  server.live.set(refresh_token, person);
  const access_token = `x.${encode({ sub: person, iat, exp: iat + 3600, n: server.made })}.x`;
  return { access_token, refresh_token, token_type: 'bearer', expires_in: 3600, expires_at: iat + 3600, user: { id: person, email: `${person}@x.test` } };
}

const json = (status: number, body: unknown, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01', ...headers } });

const network = (async (input: unknown, init?: RequestInit) => {
  const path = String(input).slice(URL_.length);
  const bearer = new Headers(init?.headers).get('Authorization')?.slice(7) ?? '';
  if (path.includes('grant_type=refresh_token')) {
    server.renewals += 1;
    if (server.offline) throw new TypeError('Failed to fetch');
    if (server.renewal) return server.renewal();
    const used = (JSON.parse(init?.body as string) as { refresh_token: string }).refresh_token;
    const person = server.live.get(used);
    if (!person) return json(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' });
    return json(200, newTokens(person));
  }
  if (path.includes('grant_type=password')) return json(200, newTokens((JSON.parse(init?.body as string) as { email: string }).email));
  const who = bearer === ANON ? 'the public key' : `${claims(bearer).sub} ${claims(bearer).n}`;
  server.calls.push(`${path.replace(/^\/(rest|auth)\/v1/, '')} as ${who}`);
  if (server.offline) throw new TypeError('Failed to fetch');
  if (bearer !== ANON && claims(bearer).exp * SECOND < server.now()) return json(401, { code: 'PGRST303', message: 'JWT expired' });
  return json(bearer === ANON ? 401 : 200, 'fine');
}) as typeof fetch;

const phone = new Map<string, string>();
const disk = {
  getItem: async (key: string) => phone.get(key) ?? null,
  setItem: async (key: string, value: string) => void phone.set(key, value),
  removeItem: async (key: string) => void phone.delete(key),
};

type App = { keeper: SessionKeeper; supabase: SupabaseClient; events: string[]; usable: boolean[]; tokens: number[] };
const open: App[] = [];

/** Opens the app, as src/lib/supabase.ts does. */
async function start(): Promise<App> {
  const events: string[] = [];
  const usable: boolean[] = [];
  const tokens: number[] = [];
  const keeper = createSessionKeeper({
    url: URL_,
    anonKey: ANON,
    sessionKey: KEY,
    storage: disk,
    network: withTimeLimit(network),
    onEnded: () => void supabase.auth.signOut({ scope: 'local' }),
    onToken: (token) => tokens.push(claims(token).n),
  });
  const supabase = createClient(URL_, ANON, {
    global: { fetch: keeper.fetch },
    auth: { storageKey: KEY, storage: keeper.storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
  keeper.watch((ok) => usable.push(ok));
  supabase.auth.onAuthStateChange((event, session) => events.push(session ? `${event} ${session.user.id}` : event));
  const app = { keeper, supabase, events, usable, tokens };
  open.push(app);
  await act();
  events.length = 0;
  return app;
}

const act = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const signedIn = (person = 'agrim', { hoursAgo = 0 } = {}) => {
  phone.set(KEY, JSON.stringify(newTokens(person)));
  vi.setSystemTime(Date.now() + hoursAgo * HOUR);
};
const saved = () => JSON.parse(phone.get(KEY) ?? 'null') as null | { access_token: string; expires_at: number; user: { id: string } };
/** One data call: its status, 0 when nothing came back. */
const ask = async (app: App, name = 'get_inbox') => (await app.supabase.rpc(name)).status;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  vi.spyOn(console, 'error').mockReturnValue(undefined);
  phone.clear();
  server.live.clear();
  Object.assign(server, { ahead: 0, made: 0, renewal: null, offline: false, calls: [], renewals: 0 });
});
afterEach(() => {
  open.length = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('opening the app after an hour away', () => {
  it('knows at once who is signed in, and asks nobody', async () => {
    signedIn('agrim', { hoursAgo: 5 });
    server.offline = true;
    const app = await start();
    const { data, error } = await app.supabase.auth.getSession();
    expect(data.session?.user).toMatchObject({ id: 'agrim', email: 'agrim@x.test' });
    expect(error).toBeNull();
    expect(await app.keeper.person()).toBe('agrim');
    expect(server.renewals).toBe(0);
  });

  it('renews once for all calls, and each goes out once with the new token', async () => {
    signedIn('agrim', { hoursAgo: 5 });
    const app = await start();
    const statuses = Promise.all(['a', 'b', 'c', 'd', 'e'].map((name) => ask(app, name)));
    await act();
    expect(await statuses).toEqual([200, 200, 200, 200, 200]);
    expect(server.renewals).toBe(1);
    expect(server.calls).toEqual(['a', 'b', 'c', 'd', 'e'].map((name) => `/rpc/${name} as agrim 2`));
    expect(app.tokens).toEqual([2]);
    expect(app.usable).toEqual([]);
  });
});

describe('no new token to be had: no connection for now', () => {
  const down: [string, () => Response | Promise<Response>][] = [
    ['503', () => json(503, { message: 'down' })],
    ['429', () => json(429, { code: 'over_request_rate_limit', message: 'Too many requests' })],
    ['409', () => json(409, { code: 'conflict', message: 'Too many concurrent token refresh requests' })],
    ['a login page', () => new Response('<html>Welcome to our Wi-Fi</html>', { status: 200 })],
    ['a request that fails', () => Promise.reject(new TypeError('Failed to fetch'))],
  ];
  it.each(down)('%s: nothing leaves, the session stays, and all goes on when it is over', async (_, answer) => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    const before = phone.get(KEY);
    server.renewal = answer;
    const first = ask(app);
    await act();
    expect(await first).toBe(0);
    expect(app.usable).toEqual([false]);
    // Whoever asks meanwhile is told at once, and the auth server is left alone.
    expect(await ask(app)).toBe(0);
    expect(server.renewals).toBe(1);
    expect(server.calls).toEqual([]);
    expect(phone.get(KEY)).toBe(before);
    expect(app.events).toEqual([]);

    await act(2 * MINUTE);
    expect(server.renewals).toBeGreaterThan(1);
    expect(server.renewals).toBeLessThan(7);
    expect(phone.get(KEY)).toBe(before);
    server.renewal = null;
    await act(MINUTE);
    expect(app.usable).toEqual([false, true]);
    expect(await ask(app)).toBe(200);
    expect(app.events).toEqual([]);
  });

  it('no answer at all: 20 seconds, for all callers together', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    server.renewal = () => new Promise(() => undefined);
    const statuses = Promise.all([ask(app), ask(app)]);
    await act(19 * SECOND);
    expect(app.usable).toEqual([]);
    await act(2 * SECOND);
    expect(await statuses).toEqual([0, 0]);
    expect(server.renewals).toBe(1);
    expect(app.usable).toEqual([false]);
  });

  it('does not wait for its timer when the network is back', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    server.offline = true;
    const first = ask(app);
    await act();
    expect(await first).toBe(0);
    server.offline = false;
    app.keeper.wake();
    await act();
    expect(app.usable).toEqual([false, true]);
  });

  it('a token that is good for another minute is used meanwhile', async () => {
    signedIn();
    vi.setSystemTime(NOW + 59 * MINUTE);
    const app = await start();
    server.renewal = () => json(503, {});
    expect(await Promise.all([ask(app), act()]).then(([status]) => status)).toBe(200);
    expect(await ask(app)).toBe(200);
    expect(server.renewals).toBe(1);
    expect(app.usable).toEqual([]);
  });

  it('a phone that cannot open its session just now sends nothing with the public key', async () => {
    signedIn();
    const app = await start();
    vi.spyOn(disk, 'getItem').mockRejectedValue(new Error('locked'));
    await expect(app.keeper.person()).rejects.toThrow('locked');
    expect(await ask(app)).toBe(0);
    expect(server.calls).toEqual([]);
    await app.keeper.check();
    await expect(app.keeper.renewed()).rejects.toThrow('locked');
    expect(app.events).toEqual([]);
    // Signing in again is the way out, and works.
    const { error } = await app.supabase.auth.signInWithPassword({ email: 'agrim', password: 'x' });
    expect(error).toBeNull();
  });

  it('live updates wait for a token they can use, and hear it when there is none', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    server.renewal = () => json(503, {});
    await expect(app.keeper.renewed()).rejects.toMatchObject({ name: 'AbortError' });
    expect(app.usable).toEqual([false]);
    server.renewal = null;
    app.keeper.wake();
    await act();
    await expect(app.keeper.renewed()).resolves.toBeUndefined();
    expect(claims(saved()?.access_token ?? '').n).toBe(2);
  });
});

describe('the refresh token is refused: signed out', () => {
  it('at the next start after signing out elsewhere', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    server.live.clear();
    const app = await start();
    expect(app.events).toEqual([]);
    const call = ask(app);
    await act();
    expect(await call).toBe(401);
    expect(app.events).toEqual(['SIGNED_OUT']);
    expect([...phone.keys()]).toEqual([]);
    expect(await app.keeper.person()).toBeNull();
  });

  it('when a call says that the session is over, long before the token runs out', async () => {
    signedIn();
    const app = await start();
    await app.keeper.check();
    expect(app.events).toEqual([]);
    vi.setSystemTime(NOW + 5 * MINUTE);
    server.live.clear();
    await app.keeper.check();
    await act();
    expect(app.events).toEqual(['SIGNED_OUT']);
    expect([...phone.keys()]).toEqual([]);
  });

  it('but not when another tab has renewed it meanwhile', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    server.renewal = () => {
      phone.set(KEY, JSON.stringify(newTokens('agrim')));
      return json(400, { code: 'refresh_token_already_used', message: 'Invalid Refresh Token: Already Used' });
    };
    expect(await Promise.all([ask(app), act()]).then(([status]) => status)).toBe(200);
    expect(app.events).toEqual([]);
  });
});

describe("a phone's clock that is wrong", () => {
  it('ten minutes slow: the server says 401, one renewal, and the call is made once more', async () => {
    signedIn();
    // The server is ten minutes ahead of the phone, and the token has just run out there.
    server.ahead = 10 * MINUTE;
    vi.setSystemTime(NOW + 52 * MINUTE);
    const app = await start();
    const statuses = Promise.all([ask(app, 'a'), ask(app, 'b')]);
    await act();
    expect(await statuses).toEqual([200, 200]);
    expect(server.renewals).toBe(1);
    expect(app.events).toEqual([]);
    // The next one comes in time: its life is measured from when it arrived.
    vi.setSystemTime(NOW + 52 * MINUTE + 59 * MINUTE);
    server.calls = [];
    expect(await Promise.all([ask(app), act()]).then(([status]) => status)).toBe(200);
    expect(server.calls).toEqual(['/rpc/get_inbox as agrim 3']);
  });

  it('two hours fast: one renewal in an hour, not one for every call', async () => {
    signedIn();
    server.ahead = -2 * HOUR;
    vi.setSystemTime(NOW + 2 * HOUR);
    const app = await start();
    for (let minute = 0; minute < 50; minute += 1) {
      const call = ask(app);
      await act(MINUTE);
      expect(await call).toBe(200);
    }
    expect(server.renewals).toBe(1);
  });

  it('a 401 for another reason is no connection, and costs one renewal, not one each time', async () => {
    signedIn();
    const app = await start();
    server.ahead = 2 * HOUR; // every token here is too old for the server
    server.renewal = () => {
      const tokens = newTokens('agrim');
      return json(200, { ...tokens, access_token: `x.${encode({ sub: 'agrim', iat: 0, exp: 1, n: 9 })}.x` });
    };
    for (let call = 0; call < 5; call += 1) expect(await Promise.all([ask(app), act()]).then(([status]) => status)).toBe(0);
    expect(server.renewals).toBe(1);
    expect(app.events).toEqual([]);
  });
});

describe('whose token a call carries', () => {
  it('never the public key while somebody is signed in, and that key for signing in', async () => {
    const app = await start();
    expect(await ask(app, 'before')).toBe(401);
    await app.supabase.auth.signInWithPassword({ email: 'agrim', password: 'x' });
    expect(await ask(app, 'after')).toBe(200);
    // As a call that left the client a moment before the sign-in.
    await expect(app.keeper.fetch(`${URL_}/rest/v1/rpc/late`, { headers: { Authorization: `Bearer ${ANON}` } })).rejects.toMatchObject({ name: 'AbortError' });
    expect(server.calls).toEqual(['/rpc/before as the public key', '/rpc/after as agrim 1']);
  });

  it("another person signs in: the earlier one's call keeps its own token", async () => {
    signedIn('agrim');
    const app = await start();
    const token = saved()?.access_token;
    await app.supabase.auth.signInWithPassword({ email: 'priya', password: 'x' });
    await app.keeper.fetch(`${URL_}/rest/v1/rpc/late`, { headers: { Authorization: `Bearer ${token}` } });
    await ask(app);
    expect(server.calls).toEqual(['/rpc/late as agrim 1', '/rpc/get_inbox as priya 2']);
  });

  it('signed out during a renewal: what comes back is not saved', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    let answer: (response: Response) => void = () => undefined;
    server.renewal = () => new Promise((resolve) => (answer = resolve));
    const call = ask(app);
    await act();
    void app.supabase.auth.signOut({ scope: 'local' });
    await act();
    expect(app.events).toEqual(['SIGNED_OUT']);
    answer(json(200, newTokens('agrim')));
    await act();
    await call;
    expect([...phone.keys()]).toEqual([]);
    expect(app.events).toEqual(['SIGNED_OUT']);
  });

  it('signing out does not wait for the network', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    server.offline = true;
    void app.supabase.auth.signOut({ scope: 'local' });
    await act();
    expect(app.events).toEqual(['SIGNED_OUT']);
  });

  it('signing out everywhere renews first: an old token would end nothing', async () => {
    signedIn('agrim', { hoursAgo: 2 });
    const app = await start();
    const done = app.supabase.auth.signOut({ scope: 'global' });
    await act();
    expect((await done).error).toBeNull();
    expect(server.calls).toEqual(['/logout?scope=global as agrim 2']);
    expect(app.events).toEqual(['SIGNED_OUT']);
  });
});

describe('what is on the device', () => {
  it("is auth-js's own session, with the time by this phone's clock", async () => {
    const app = await start();
    server.ahead = 3 * HOUR;
    await app.supabase.auth.signInWithPassword({ email: 'agrim', password: 'x' });
    expect(saved()).toMatchObject({ expires_at: NOW / SECOND + 3600, user: { id: 'agrim' }, token_type: 'bearer' });
    // What auth-js writes back later leaves it alone.
    vi.setSystemTime(NOW + 30 * MINUTE);
    const { data } = await app.supabase.auth.getSession();
    await app.keeper.storage.setItem(KEY, JSON.stringify({ ...data.session, user: { id: 'agrim', email: 'new@x.test' } }));
    expect(saved()).toMatchObject({ expires_at: NOW / SECOND + 3600, user: { email: 'new@x.test' } });
  });

  it('is where auth-js keeps it by default, so an update signs nobody out', () => {
    const plain = createClient('https://abc.supabase.co', ANON, { auth: { autoRefreshToken: false, persistSession: false } });
    expect((plain.auth as unknown as { storageKey: string }).storageKey).toBe('sb-abc-auth-token');
  });
});
