// What stays on the device, against the real query client: the queue outlives the cache, a
// failed message stays, nothing is left after signing out, and nobody's words go into another
// account. A phone is a Map here, and a restart is the modules loaded again.
import { environmentManager, focusManager, onlineManager, QueryObserver } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSubscribe } from '@tanstack/react-query-persist-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '7a0c3f0e-6d3b-4c43-9a1e-2f4b1c9d8e7f';
const NOW = '2026-12-24T10:00:00+00:00';
const CACHE = 'meshfolk-query-cache';
const QUEUE = 'meshfolk-offline-queue';
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const phone = vi.hoisted(() => ({
  disk: new Map<string, string>(),
  /** Every storage call takes this long. */
  ms: 0,
  failWrites: 0,
  failReads: 0,
  person: 'agrim' as string | null,
  failSession: 0,
  /** Does the line carry anything (lineWatch.test.ts has the real one)? */
  tellLine: null as null | ((good: boolean) => void),
  /** The keeper of the session (sessionKeeper.test.ts has the real one). */
  tellUsable: null as null | ((usable: boolean) => void),
  checks: 0,
}));

vi.mock('@react-native-async-storage/async-storage', () => {
  const wait = () => new Promise<void>((resolve) => (phone.ms ? setTimeout(resolve, phone.ms) : resolve()));
  return {
    default: {
      getItem: async (key: string) => {
        await wait();
        if (phone.failReads-- > 0) throw new Error('read');
        return phone.disk.get(key) ?? null;
      },
      setItem: async (key: string, value: string) => {
        await wait();
        if (phone.failWrites-- > 0) throw new Error('full');
        phone.disk.set(key, value);
      },
      removeItem: async (key: string) => {
        await wait();
        phone.disk.delete(key);
      },
    },
  };
});
vi.mock('@react-native-community/netinfo', () => ({ default: { configure: () => undefined, addEventListener: () => () => undefined } }));
vi.mock('./env', () => ({ env: { supabaseUrl: 'https://server.example' } }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock('./supabase', () => ({
  lineWatch: {
    watch: (tell: (good: boolean) => void) => {
      phone.tellLine = tell;
      return () => undefined;
    },
    wake: () => undefined,
  },
  sessionKeeper: {
    person: async () => {
      if (phone.failSession-- > 0) throw new Error('session');
      return phone.person;
    },
    watch: (tell: (usable: boolean) => void) => {
      phone.tellUsable = tell;
      return () => undefined;
    },
    wake: () => undefined,
    check: async () => void (phone.checks += 1),
  },
}));

const message = (client_id: string, body = `text ${client_id}`) => ({
  conversation_id: 'chat',
  client_id,
  body,
  sent_at: '2026-12-24T10:00:00.000Z',
});

/** The server: what it stored, and what it answers. */
const server = { got: [] as unknown[], answer: null as null | (() => unknown), told: 0 };
const act = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

let stop: (() => void) | null = null;

/** Start the app: the modules as new, the queue registered, the saved data restored. */
async function start() {
  stop?.();
  vi.resetModules();
  const query = await import('./query');
  const { applyOfflineMutations, offlineKeys, registerOfflineMutation } = await import('./offlineQueue');
  const { recentFailures } = await import('./report');
  const { ApiError } = await import('./api');
  const perform = async (variables: unknown) => {
    const answer = server.answer?.();
    if (answer instanceof Promise) await answer;
    else if (answer) throw answer;
    server.got.push(variables);
  };
  registerOfflineMutation(offlineKeys.sendMessage, perform, { onSuccess: () => void (server.told += 1), onSettled: () => void (server.told += 1) });
  registerOfflineMutation(offlineKeys.setNote, perform, { retries: Infinity, onSuccess: () => void (server.told += 1) });
  registerOfflineMutation(offlineKeys.respondToIntro, perform);
  const client = query.queryClient;
  applyOfflineMutations(client);
  client.mount();
  const options = { queryClient: client, ...query.persistOptions };
  const restored = persistQueryClientRestore(options).then(query.resumeAfterRestore, query.resumeAfterRestore);
  await act(phone.ms * 10);
  await restored;
  const unsubscribe = persistQueryClientSubscribe(options);
  stop = () => {
    unsubscribe();
    client.unmount();
  };
  const send = (variables: object, mutationKey: readonly unknown[] = offlineKeys.sendMessage) =>
    void client
      .getMutationCache()
      .build(client, { mutationKey, scope: { id: 'send' } })
      .execute(variables)
      .catch(() => undefined);
  const queued = () =>
    client
      .getMutationCache()
      .getAll()
      .map((m) => {
        const v = m.state.variables as { client_id?: string; request_id?: string };
        return `${v.client_id ?? v.request_id} ${m.state.status}${m.state.error ? ` ${(m.state.error as { code?: string }).code}` : ''}`;
      });
  return { ...query, client, send, queued, offlineKeys, recentFailures, ApiError };
}

const items = () => (JSON.parse(phone.disk.get(QUEUE) ?? '{"items":[]}') as { items: { id: string; state: string }[] }).items;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z') });
  // In Node TanStack counts itself as a server, where nothing is ever collected.
  environmentManager.setIsServer(() => false);
  phone.disk.clear();
  Object.assign(phone, { ms: 0, failWrites: 0, failReads: 0, failSession: 0, person: 'agrim', tellUsable: null, tellLine: null, checks: 0 });
  Object.assign(server, { got: [], answer: null, told: 0 });
  onlineManager.setOnline(true);
});

afterEach(() => {
  stop?.();
  stop = null;
  vi.useRealTimers();
});

describe('the queue on the device', () => {
  it('is written at once, and sent after a restart three days later, in order', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    app.send(message('a'));
    app.send(message('b'));
    await act();
    expect(items().map((i) => i.id)).toEqual(['send_message:a', 'send_message:b']);

    await act(3 * DAY);
    onlineManager.setOnline(true);
    stop?.();
    const again = await start();
    await act(10);
    expect(server.got).toEqual([message('a'), message('b')]);
    expect(again.queued()).toEqual([]);
    expect(phone.disk.has(QUEUE)).toBe(false);
  });

  it('outlives a change of the cached shapes and an unreadable cache', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    app.send(message('a'));
    await act();
    for (const cache of [JSON.stringify({ owner: 'agrim', buster: 'old', timestamp: Date.now(), clientState: { queries: [], mutations: [] } }), '{broken']) {
      phone.disk.set(CACHE, cache);
      expect((await start()).queued()).toEqual(['a pending']);
    }
  });

  it('takes over what a build up to 1.1.0 kept inside the cache, however old the cache', async () => {
    onlineManager.setOnline(false);
    const saved = (client_id: string, status: string, error: unknown) => ({
      mutationKey: ['offline', 'send_message'],
      state: { status, error, isPaused: status === 'pending', variables: message(client_id), submittedAt: Date.now() - 2 * DAY },
    });
    phone.disk.set(
      CACHE,
      JSON.stringify({
        owner: 'agrim',
        buster: '2',
        timestamp: Date.now() - 2 * DAY,
        clientState: { queries: [], mutations: [saved('a', 'pending', null), saved('b', 'error', { code: 'unknown' })] },
      }),
    );
    expect((await start()).queued()).toEqual(['a pending', 'b error unknown']);
    expect(items()).toHaveLength(2);
    // And once: the next start reads them from the queue only.
    expect((await start()).queued()).toEqual(['a pending', 'b error unknown']);
  });

  it('shows what waited more than 7 days as not sent, after a restart and in a running app', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    app.send(message('a'));
    await act(7 * DAY + MINUTE);
    onlineManager.setOnline(true);
    await act(MINUTE);
    expect(app.queued()).toEqual(['a error too_old']);
    expect((await start()).queued()).toEqual(['a error too_old']);
    expect(server.got).toEqual([]);

    // Coming back to the app is enough too.
    onlineManager.setOnline(false);
    app.client.clear();
    const third = await start();
    third.send(message('c'));
    await act(8 * DAY);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(third.queued()).toContain('c error too_old');
    focusManager.setFocused(undefined);
  });

  it('is never read, sent or shown for another person, and is deleted', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    app.send(message('a'));
    await act();
    phone.person = 'priya';
    stop?.();
    onlineManager.setOnline(true);
    const other = await start();
    await act(MINUTE);
    expect(other.queued()).toEqual([]);
    expect(server.got).toEqual([]);
    expect(phone.disk.has(QUEUE)).toBe(false);
  });

  it('makes room when storage is full, and is not lost when the session cannot be read at first', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    phone.failWrites = 1;
    app.send(message('a'));
    await act();
    expect(items()).toHaveLength(1);

    phone.failSession = 2;
    const again = await start();
    expect(again.queued()).toEqual([]);
    again.claimCache('agrim');
    await act();
    expect(again.queued()).toEqual(['a pending']);
    expect(items()).toHaveLength(1);
  });
});

describe('a message that failed', () => {
  it('stays for hours and over a restart, until it is sent again', async () => {
    const app = await start();
    server.answer = () => new app.ApiError('unknown', { status: 500 });
    app.send(message('a'));
    await act(MINUTE);
    expect(app.queued()).toEqual(['a error unknown']);
    await act(6 * 60 * MINUTE);
    expect(app.queued()).toEqual(['a error unknown']);

    const again = await start();
    expect(again.queued()).toEqual(['a error unknown']);
    server.answer = null;
    again.send(message('a'));
    await act();
    expect(server.got).toEqual([message('a')]);
    expect(again.queued()).toEqual([]);
    expect(items()).toEqual([]);
  });

  it('leaves the device when the person discards it', async () => {
    const app = await start();
    server.answer = () => new app.ApiError('refused', { status: 400 });
    app.send(message('a'));
    await act(MINUTE);
    expect(items()).toHaveLength(1);
    const { discardQueued } = await import('./offlineQueue');
    discardQueued(app.client, app.offlineKeys.sendMessage, (v) => v.conversation_id === 'chat');
    await act();
    expect(items()).toEqual([]);
  });

  it('knows whether a sign-out would delete something unsent', async () => {
    const app = await start();
    const { hasUnsent } = await import('./offlineQueue');
    expect(hasUnsent(app.client)).toBe(false);
    onlineManager.setOnline(false);
    app.send(message('a'));
    await act();
    expect(hasUnsent(app.client)).toBe(true);
    onlineManager.setOnline(true);
    await act(MINUTE);
    expect(server.got).toEqual([message('a')]);
    expect(hasUnsent(app.client)).toBe(false);
    server.answer = () => new app.ApiError('refused', { status: 400 });
    app.send(message('b'));
    await act(MINUTE);
    expect(hasUnsent(app.client)).toBe(true);
  });

  it('an answer whose first try may have arrived is not reported as closed', async () => {
    const app = await start();
    const answers = [new app.ApiError('network'), new app.ApiError('not_allowed')];
    server.answer = () => answers.shift();
    app.send({ request_id: 'r', accept: true }, app.offlineKeys.respondToIntro);
    await act(MINUTE);
    expect(app.queued()).toEqual([]);

    server.answer = () => new app.ApiError('not_allowed');
    app.send({ request_id: 's', accept: true }, app.offlineKeys.respondToIntro);
    await act(MINUTE);
    expect(app.queued()).toEqual(['s error not_allowed']);
  });
});

describe('retries', () => {
  async function tries(make: (e: Awaited<ReturnType<typeof start>>['ApiError']) => unknown) {
    const app = await start();
    let count = 0;
    server.answer = () => {
      count += 1;
      return make(app.ApiError);
    };
    app.send(message('a'));
    await act(5 * MINUTE);
    return count;
  }

  it('tries again after 5xx, 408, 429 and no response only', async () => {
    for (const status of [500, 503, 408, 429]) {
      expect(await tries((E) => new E('unknown', { status }))).toBe(4);
      phone.disk.clear();
    }
    expect(await tries((E) => new E('network'))).toBe(4);
    phone.disk.clear();
    expect(await tries((E) => new E('refused', { status: 422 }))).toBe(1);
    phone.disk.clear();
    expect(await tries(() => new TypeError('a mistake in the app'))).toBe(1);
  });
});

describe('signing out', () => {
  it.each([0, 40, 400])('leaves nothing on the device 5 seconds later (storage takes %i ms)', async (ms) => {
    onlineManager.setOnline(false);
    const app = await start();
    app.client.setQueryData(['blocked'], []);
    app.send(message('a'));
    await act(5000);
    expect([...phone.disk.keys()].sort()).toEqual([QUEUE, CACHE].sort());

    // A save of both is under way, and another one waits for its turn, when the person leaves.
    phone.ms = ms;
    app.client.setQueryData(['blocked'], [{ first_name: 'Sam' }]);
    app.send(message('b'));
    await act(1000 + ms / 2);
    app.client.setQueryData(['blocked'], []);
    app.send(message('c'));
    const gone = app.clearQueryCache();
    app.client.setQueryData(['blocked'], []);
    await act(5000);
    await gone;
    expect([...phone.disk.keys()]).toEqual([]);
    expect(app.queued()).toEqual([]);
    await act(MINUTE);
    expect([...phone.disk.keys()]).toEqual([]);
  });

  it('then another person signs in: only theirs is kept', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    app.send(message('a'));
    await act();
    void app.clearQueryCache();
    app.claimCache('priya');
    phone.person = 'priya';
    app.send(message('p'));
    app.client.setQueryData(['blocked'], []);
    await act(5000);
    expect(JSON.parse(phone.disk.get(QUEUE) ?? '')).toMatchObject({ owner: 'priya', items: [{ id: 'send_message:p' }] });
    expect(items()).toHaveLength(1);
    expect(JSON.parse(phone.disk.get(CACHE) ?? '')).toMatchObject({ owner: 'priya' });
  });
});

describe('an action that is still being tried when its person signs out', () => {
  const note = { contact_id: 'sam', body: "Agrim's private line" };

  it('is never sent for the next person', async () => {
    const app = await start();
    server.answer = () => new app.ApiError('network');
    app.send(note, app.offlineKeys.setNote);
    app.send(message('a'));
    await act(3000);

    phone.person = null;
    void app.clearQueryCache();
    await act(3000);
    phone.person = 'priya';
    app.claimCache('priya');
    server.answer = null;
    app.send(message('p'));
    await act(5 * MINUTE);
    expect(server.got).toEqual([message('p')]);
    expect(app.queued()).toEqual([]);
    expect(items()).toEqual([]);
  });

  it('and not in the moment when another tab has signed somebody else in', async () => {
    const app = await start();
    server.answer = () => new app.ApiError('network');
    app.send(note, app.offlineKeys.setNote);
    await act(3000);
    phone.person = 'priya';
    server.answer = null;
    await act(MINUTE);
    expect(server.got).toEqual([]);
  });

  it('its answer, arriving late, touches nothing of the next person', async () => {
    const app = await start();
    let arrive: () => void = () => undefined;
    server.answer = () => new Promise<void>((resolve) => (arrive = resolve));
    app.send(message('a'));
    await act();
    void app.clearQueryCache();
    phone.person = 'priya';
    app.claimCache('priya');
    arrive();
    await act(MINUTE);
    expect(server.told).toBe(0);

    server.answer = null;
    app.send(message('p'));
    await act();
    expect(server.told).toBe(2);
  });

  it('waits when the phone cannot say who is signed in', async () => {
    const app = await start();
    phone.failSession = 2;
    app.send(message('a'));
    await act();
    expect(server.got).toEqual([]);
    await act(10_000);
    expect(server.got).toEqual([message('a')]);
  });
});

describe('a line that carries nothing', () => {
  it('counts as offline: a message on its way waits before its tries are used up, and goes out by itself', async () => {
    const app = await start();
    server.answer = () => new app.ApiError('network');
    app.send(message('a'));
    await act();
    phone.tellLine?.(false); // the call got no answer, nor did the question after it
    expect(onlineManager.isOnline()).toBe(false);
    await act(10 * MINUTE);
    expect(app.queued()).toEqual(['a pending']);
    server.answer = null;
    phone.tellLine?.(true);
    await act(10);
    expect(server.got).toEqual([message('a')]);
    expect(app.queued()).toEqual([]);
  });

  it('is told apart from a token that is not to be had: both must be there', async () => {
    await start();
    phone.tellLine?.(false);
    phone.tellUsable?.(false);
    phone.tellLine?.(true);
    expect(onlineManager.isOnline()).toBe(false);
    phone.tellUsable?.(true);
    expect(onlineManager.isOnline()).toBe(true);
  });
});

describe('no token to be had for now', () => {
  it('counts as offline: a message waits, uses up no tries, and goes out once', async () => {
    const app = await start();
    phone.tellUsable?.(false);
    expect(onlineManager.isOnline()).toBe(false);
    app.send(message('a'));
    await act(60 * MINUTE);
    expect(app.queued()).toEqual(['a pending']);
    expect(items()).toHaveLength(1);
    phone.tellUsable?.(true);
    await act();
    expect(server.got).toEqual([message('a')]);
  });

  it('a call that says the session is over ends nothing by itself: the auth server is asked', async () => {
    const app = await start();
    server.answer = () => new app.ApiError('unauthenticated');
    app.send(message('a'));
    await act(MINUTE);
    expect(phone.checks).toBe(1);
    expect(app.queued()).toEqual(['a error unauthenticated']);
  });
});

describe('the copies on the device', () => {
  const saved = (daysOld: number) => {
    const row = (queryKey: unknown[], data: unknown, age: number) => ({
      queryKey,
      queryHash: JSON.stringify(queryKey),
      state: { data, status: 'success', dataUpdatedAt: Date.now() - age * DAY, fetchStatus: 'idle' },
    });
    const queries = [row(['blocked'], [], daysOld), row(['network'], [], daysOld), row(['past-requests'], [], daysOld + 25)];
    phone.disk.set(CACHE, JSON.stringify({ owner: 'agrim', buster: '3', timestamp: Date.now() - daysOld * DAY, clientState: { queries, mutations: [] } }));
  };

  it('can be read after 29 days away, and are gone after 31', async () => {
    onlineManager.setOnline(false);
    saved(29);
    const app = await start();
    expect(app.client.getQueryData(['network'])).toEqual([]);
    expect(app.client.getQueryData(['blocked'])).toEqual([]);
    expect(app.client.getQueryData(['past-requests'])).toBeUndefined();
    saved(31);
    expect((await start()).client.getQueryData(['network'])).toBeUndefined();
  });

  it('stay while the app sleeps in memory for three weeks', async () => {
    saved(2);
    const app = await start();
    await act(21 * DAY);
    expect(app.client.getQueryData(['blocked'])).toEqual([]);
  });
});

describe('"Try again" on an error screen', () => {
  it('drops the cached copies on the device and in memory, never the queue', async () => {
    onlineManager.setOnline(false);
    const app = await start();
    app.client.setQueryData(['blocked'], []);
    app.send(message('a'));
    await act(5000);
    await app.dropCachedData({ keepMe: false });
    expect(phone.disk.has(CACHE)).toBe(false);
    expect(app.client.getQueryData(['blocked'])).toBeUndefined();
    expect(app.queued()).toEqual(['a pending']);
    expect(items()).toHaveLength(1);
  });

  it('a saved row that does not fit is left out at start', async () => {
    const row = (queryKey: unknown[], data: unknown) => ({
      queryKey,
      queryHash: JSON.stringify(queryKey),
      state: { data, status: 'success', dataUpdatedAt: Date.now(), fetchStatus: 'idle' },
    });
    const app = await start();
    app.client.setQueryData(['blocked'], []);
    await act(5000);
    const saved = JSON.parse(phone.disk.get(CACHE) ?? '') as { clientState: { queries: unknown[] } };
    saved.clientState.queries = [row(['blocked'], []), row(['network'], [{ first_name: null }]), null];
    phone.disk.set(CACHE, JSON.stringify(saved));
    const again = await start();
    expect(again.client.getQueryData(['blocked'])).toEqual([]);
    expect(again.client.getQueryData(['network'])).toBeUndefined();
  });
});

describe('the lists after a restart', () => {
  const NETWORK = ['network'];
  const ME = ['profile', 'me', 'agrim'];
  const me = (tour_done_at: string | null) => ({
    id: ID, first_name: 'Agrim', avatar: 0, bio: null, tags: [], created_at: NOW, updated_at: NOW, tour_done_at, ai_enabled: null, adult_confirmed_at: NOW,
  });

  /** Saves my network and profile, starts again, and says which of the two are read. */
  async function readAfterRestart(tourDoneAt: string | null) {
    const app = await start();
    app.client.setQueryData(NETWORK, []);
    app.client.setQueryData(ME, me(tourDoneAt));
    await act(5000);
    await act(120 * MINUTE);
    const again = await start();
    const reads: string[] = [];
    for (const queryKey of [NETWORK, ME]) {
      const data = again.client.getQueryData(queryKey);
      expect(data).toBeDefined();
      new QueryObserver(again.client, { queryKey, queryFn: () => (reads.push(queryKey[0]), data) }).subscribe(() => undefined);
    }
    await act(MINUTE);
    return reads;
  }

  it('are not read by the clock: the check for changes does that (src/lib/realtime/versions.ts)', async () => {
    expect(await readAfterRestart('2026-12-01T10:00:00+00:00')).toEqual([]);
  });

  it('but for my profile while the tour is not done: another device may have done it', async () => {
    expect(await readAfterRestart(null)).toEqual(['profile']);
  });

  it('a search or an AI draft is not on the device', async () => {
    const app = await start();
    app.client.setQueryData(['blocked'], []);
    app.client.setQueryData(['search', 'fundraising'], { tags: [], direct: [], through: [] });
    app.client.setQueryData(['draft', 'intro', 'sam', 'fundraising'], { status: 'ok', data: 'Hi Sam' });
    await act(5000);
    const saved = JSON.parse(phone.disk.get(CACHE) ?? '') as { clientState: { queries: { queryKey: unknown[] }[] } };
    expect(saved.clientState.queries.map((row) => row.queryKey)).toEqual([['blocked']]);
  });
});
