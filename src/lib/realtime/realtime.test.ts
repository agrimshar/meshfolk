// Live updates against a fake api: what is handled once, what catch-up replays, and what happens
// while the channel is down.
import { onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppNotification, LiveStatus, Message, NotificationKind } from '../api.types';
import type { ChatMessages } from '../cache';
import { appEvents, type ConnectedEvent } from '../events';
import { queryKeys } from '../queryKeys';
import { checkForChanges, startRealtime } from './index';
import { liveDomains } from './registry';
import { caughtUpStore, realtimeStore } from './state';

const server = vi.hoisted(() => ({
  status: 'closed' as string,
  refuse: 0,
  joins: 0,
  stored: [] as unknown[],
  notify: (_: unknown) => undefined as void,
  send: (_: unknown) => undefined as void,
  /** What get_versions says about my lists; an error code instead of an answer. */
  lists: 'same' as string,
  asks: 0,
  refuses: null as string | null,
  onAsk: () => undefined as unknown,
  /** The reads of the notifications themselves. */
  reads: [] as unknown[],
}));
const disk = vi.hoisted(() => new Map<string, string>());
const app = vi.hoisted(() => ({ state: 'active', change: (_: string) => undefined as void }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => disk.get(key) ?? null,
    setItem: async (key: string, value: string) => void disk.set(key, value),
    removeItem: async (key: string) => void disk.delete(key),
  },
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    get currentState() {
      return app.state;
    },
    addEventListener: (_: string, change: (state: string) => void) => {
      app.change = (state) => {
        app.state = state;
        change(state);
      };
      return { remove: () => undefined };
    },
  },
}));
vi.mock('../backend', () => {
  const join = async (listen: () => void) => {
    server.joins += 1;
    if (server.refuse > 0) {
      server.refuse -= 1;
      throw new Error('not_allowed');
    }
    listen();
    server.status = 'live';
    return async () => undefined;
  };
  return {
    api: {
      getVersions: async () => {
        server.asks += 1;
        await server.onAsk();
        if (server.refuses) throw Object.assign(new Error(server.refuses), { code: server.refuses });
        const newest = (server.stored as { id: number }[]).at(-1)?.id ?? 0;
        return { network: server.lists, chats: server.lists, inbox: server.lists, profile: server.lists, notifications: newest };
      },
      listNotifications: async (options: { after_id?: number; limit: number }) => {
        server.reads.push(options);
        const all = server.stored as { id: number }[];
        return options.after_id === undefined
          ? all.slice(-options.limit)
          : all.filter((n) => n.id > options.after_id!).slice(0, options.limit);
      },
      realtime: {
        status: () => server.status as LiveStatus,
        onNotification: (handler: typeof server.notify) => join(() => (server.notify = handler)),
        onMessage: (handler: typeof server.send) => join(() => (server.send = handler)),
      },
    },
  };
});

const notification = (id: number, kind: NotificationKind, more: Partial<AppNotification> = {}): AppNotification => ({
  id, user_id: 'me', kind, request_id: null, conversation_id: null, actor_id: null, created_at: new Date().toISOString(), ...more,
});
const message = (id: number, kind: Message['kind'] = 'text'): Message => ({
  id, conversation_id: 'chat', sender_id: 'sam', kind, body: 'hi', client_id: null, created_at: new Date().toISOString(),
});

let client: QueryClient;
let refreshed: string[];
let connected: ConnectedEvent[];
let stop: () => void;
let forget: () => void;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const status = () => realtimeStore.get().status;
const CURSOR = 'meshfolk-local:last-notification:me';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z') });
  Object.assign(server, { status: 'closed', refuse: 0, joins: 0, stored: [], reads: [], lists: 'same', asks: 0, refuses: null, onAsk: () => undefined });
  app.state = 'active';
  onlineManager.setOnline(true);
  disk.clear();
  client = new QueryClient();
  refreshed = [];
  vi.spyOn(client, 'invalidateQueries').mockImplementation(async (filters) => {
    refreshed.push((filters?.queryKey ?? []).join('/'));
  });
  connected = [];
  forget = appEvents.connected.on((event) => connected.push(event));
  stop = () => undefined;
});
afterEach(() => {
  stop();
  forget();
  vi.useRealTimers();
});

async function start() {
  stop = startRealtime('me', client);
  await wait(0);
  refreshed.length = 0;
  server.asks = 0;
}

describe('the registry', () => {
  it('no kind is handled by two domains', () => {
    const tools = { userId: 'me', client, log: () => undefined, later: () => undefined };
    const kinds = liveDomains.flatMap((domain) => Object.keys(domain(tools).notifications ?? {}));
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});

describe('whether my lists are current', () => {
  it('known once the server has said which changed, also when none did; not after sign-out', async () => {
    server.refuse = 99;
    let answer = () => undefined as void;
    server.onAsk = () => new Promise<void>((resolve) => (answer = resolve));
    stop = startRealtime('me', client);
    await wait(0);
    expect(caughtUpStore.get()).toBe(false);
    answer();
    await wait(0);
    expect(caughtUpStore.get()).toBe(true);
    stop();
    expect(caughtUpStore.get()).toBe(false);
  });
});

describe('what arrives live', () => {
  it('a connection refreshes the network and opens the popup, once', async () => {
    await start();
    const n = notification(5, 'connected', { actor_id: 'priya' });
    server.notify(n);
    server.notify(n);
    expect(connected).toEqual([{ contactId: 'priya', source: 'notification', outcome: 'connected', live: true }]);
    expect(refreshed).toEqual(['network', 'search', 'vouch-candidates', 'profile/priya', 'story/priya']);
  });

  it('a late yes to my ask through a link: said once more only when it was missed, however long ago', async () => {
    const heard = vi.fn();
    const stop = appEvents.linkYes.on(heard);
    await start();
    server.notify(notification(5, 'connected', { actor_id: 'priya' }));
    server.notify(notification(6, 'link_yes', { actor_id: 'priya' }));
    expect(connected).toHaveLength(1);
    expect(heard).not.toHaveBeenCalled();
    const hoursAgo = { actor_id: 'sam', created_at: '2026-12-24T07:00:00Z' };
    server.stored.push(notification(7, 'connected', hoursAgo), notification(8, 'link_yes', hoursAgo));
    await wait(30_000);
    checkForChanges();
    await wait(0);
    stop();
    expect(connected).toHaveLength(1);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('someone I know met me again: our story, and the event says so', async () => {
    await start();
    server.notify(notification(5, 'met_again', { actor_id: 'priya' }));
    expect(connected).toEqual([{ contactId: 'priya', source: 'notification', outcome: 'already', metAgain: true, live: true }]);
    expect(refreshed).toEqual(['story/priya']);
  });

  it('a yes, for the one who introduced; help, for the one who asked; a reminder, for whoever still has to answer', async () => {
    await start();
    server.notify(notification(5, 'intro_opened', { request_id: 'ask', conversation_id: 'chat' }));
    expect(refreshed.splice(0)).toEqual(['inbox', 'past-requests', 'chats', 'introductions']);
    server.notify(notification(6, 'intro_helped', { request_id: 'ask', conversation_id: 'chat' }));
    expect(refreshed.splice(0)).toEqual(['inbox', 'past-requests', 'chats', 'ask-status']);
    server.notify(notification(7, 'answer_reminder', { request_id: 'ask' }));
    expect(refreshed).toEqual(['inbox']);
  });

  it('introducing two people: the offer, its reminder and the yes from both refresh their own lists', async () => {
    await start();
    server.notify(notification(5, 'intro_offer'));
    server.notify(notification(6, 'answer_reminder'));
    expect(refreshed.splice(0)).toEqual(['inbox-introductions', 'inbox-introductions']);
    server.notify(notification(7, 'intro_opened', { conversation_id: 'chat' }));
    expect(refreshed).toEqual(['inbox-introductions', 'chats', 'open-thanks', 'network', 'search', 'story', 'introductions']);
  });

  it('a kept ask found someone: the asks I keep, and the next step, which any news can change', async () => {
    await start();
    server.notify(notification(5, 'ask_found', { actor_id: 'sam' }));
    expect(refreshed.splice(0)).toEqual(['kept-asks']);
    server.notify(notification(6, 'link_ask'));
    server.notify(notification(7, 'intro_request', { request_id: 'ask' }));
    await wait(300);
    expect(refreshed.filter((key) => key === 'next-step')).toHaveLength(1);
  });

  it('a kind this build does not know changes nothing', async () => {
    await start();
    server.notify(notification(5, 'plan_invited' as NotificationKind));
    expect(refreshed).toEqual([]);
  });

  it('messages go into the open chat in place; many at once refresh the Chats list once', async () => {
    client.setQueryData<ChatMessages>(queryKeys.messages('chat'), { list: [message(1)], older: false, upTo: 1 });
    await start();
    server.send(message(3));
    server.send(message(2));
    server.send(message(3));
    const cached = client.getQueryData<ChatMessages>(queryKeys.messages('chat'));
    expect(cached?.list.map((m) => m.id)).toEqual([3, 2, 1]);
    expect(refreshed).toEqual([]);
    await wait(300);
    expect(refreshed).toEqual(['chats']);
    server.send(message(4, 'system'));
    expect(refreshed).toEqual(['chats', 'conversation/chat']);
  });
});

describe('my code, opened as a link', () => {
  const held = () => client.getQueryData(queryKeys.qrToken);
  /** What arrived while nobody listened is read now. */
  const missed = async (id: number, ageMs: number) => {
    await wait(30_000);
    client.setQueryData(queryKeys.qrToken, { token: 'shown', expiresAt: 1 });
    server.stored.push(notification(id, 'code_held', { created_at: new Date(Date.now() - ageMs).toISOString() }));
    checkForChanges();
    await wait(0);
    expect(disk.get(CURSOR)).toBe(String(id));
  };

  it('the code on screen goes when it was used just now, live or missed; an older use changes nothing', async () => {
    await start();
    client.setQueryData(queryKeys.qrToken, { token: 'shown', expiresAt: 1 });
    server.notify(notification(5, 'code_held'));
    expect(held()).toBeUndefined();
    await missed(6, 61_000);
    expect(held()).toBeDefined();
    await missed(7, 5_000);
    expect(held()).toBeUndefined();
  });

  it('the owner hears of it once, when it happens; not of one that was missed', async () => {
    const heard = vi.fn();
    const stop = appEvents.codeHeld.on(heard);
    await start();
    server.notify(notification(5, 'code_held'));
    await missed(6, 5_000);
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('its reader asks to connect: the list behind "Nora scanned your code" is read again', async () => {
    await start();
    server.notify(notification(5, 'link_ask'));
    expect(refreshed).toEqual(['link-asks']);
  });
});

describe('catching up', () => {
  it('the first run on a device only learns where it is', async () => {
    server.stored = [notification(1, 'connected', { actor_id: 'sam' }), notification(2, 'intro_request')];
    await start();
    expect(connected).toEqual([]);
    expect(disk.get(CURSOR)).toBe('2');
    expect(server.reads).toEqual([]);
  });

  it('a cold start replays what was missed; an old connection opens no popup', async () => {
    disk.set(CURSOR, '1');
    server.stored = [
      notification(1, 'connected', { actor_id: 'sam' }),
      notification(2, 'connected', { actor_id: 'old', created_at: '2026-12-24T09:00:00Z' }),
      notification(3, 'connected', { actor_id: 'priya' }),
    ];
    await start();
    expect(connected).toEqual([{ contactId: 'priya', source: 'notification', outcome: 'connected', live: false }]);
    expect(disk.get(CURSOR)).toBe('3');
  });

  it('a live one never hides an older missed one, and is not handled again', async () => {
    await start();
    const [missed, live] = [notification(7, 'connected', { actor_id: 'sam' }), notification(8, 'connected', { actor_id: 'priya' })];
    server.stored = [missed, live];
    server.notify(live);
    app.change('active');
    await wait(0);
    expect(connected.map((event) => event.contactId)).toEqual(['priya', 'sam']);
  });

  it('asked for while one is reading, it runs once more', async () => {
    await start();
    server.onAsk = () => new Promise((resolve) => setTimeout(resolve, 1000));
    app.change('active');
    app.change('active');
    app.change('active');
    await wait(3000);
    expect(server.asks).toBe(2);
  });

  it('asks one question and reads only what changed', async () => {
    client.setQueryData(queryKeys.inbox, []);
    client.setQueryData(queryKeys.versions, { network: null, chats: null, profile: null, inbox: { version: 'same', at: Date.now() } });
    await start();
    await wait(60_000);
    expect([server.asks, server.reads, refreshed]).toEqual([1, [], ['conversation']]);
    refreshed.length = 0;
    server.lists = 'other';
    server.stored = [notification(1, 'answer_reminder', { request_id: 'ask' })];
    await wait(60_000);
    expect(server.reads).toHaveLength(1);
    expect(refreshed).toEqual(['inbox', 'inbox', 'inbox-introductions', 'conversation']);
  });

  it('the open chat is read again when my chats changed, though the Chats list was never loaded; another as it opens', async () => {
    const reads: string[] = [];
    const chat = (id: string) => ({
      queryKey: queryKeys.messages(id),
      queryFn: async () => {
        reads.push(id);
        return { list: [message(1)], older: false, upTo: 1 };
      },
      staleTime: 30_000,
    });
    // Read a moment ago, before the app was closed: too new to be read again as it opens.
    for (const id of ['open', 'other']) client.setQueryData<ChatMessages>(queryKeys.messages(id), { list: [message(1)], older: false, upTo: 1 });
    const close = new QueryObserver(client, chat('open')).subscribe(() => undefined);
    stop = startRealtime('me', client);
    await wait(0);
    expect(reads).toEqual(['open']);
    expect(refreshed).toContain('messages/other');
    reads.length = 0;
    refreshed.length = 0;
    await wait(60_500);
    expect(reads).toEqual([]);
    expect(refreshed).not.toContain('messages/other');
    server.lists = 'other';
    await wait(60_000);
    expect(reads).toEqual(['open']);
    expect(refreshed).toContain('messages/other');
    close();
  });

  it('the next step is looked up again when a list changed or after a time away, not in a quiet minute', async () => {
    const steps = () => refreshed.splice(0).filter((key) => key === 'next-step').length;
    client.setQueryData(queryKeys.chats, []);
    client.setQueryData(queryKeys.versions, { network: null, inbox: null, profile: null, chats: { version: 'same', at: Date.now() } });
    await start();
    await wait(60_500);
    expect(steps()).toBe(0);
    server.lists = 'other';
    await wait(60_000);
    expect(steps()).toBe(1);
    server.lists = 'same';
    await wait(60_000);
    refreshed.length = 0;
    app.change('active');
    await wait(300);
    expect(steps()).toBe(1);
  });

  it('people who wait for my yes are looked up again only after a time away', async () => {
    await start();
    await wait(60_000);
    expect(refreshed).not.toContain('link-asks');
    app.change('active');
    await wait(0);
    expect(refreshed).toContain('link-asks');
  });

  it('a screen that comes into view asks at once, screens that change quickly ask once', async () => {
    checkForChanges();
    expect(server.asks).toBe(0);
    await start();
    await wait(3000);
    checkForChanges();
    checkForChanges();
    await wait(0);
    checkForChanges();
    expect(server.asks).toBe(1);
  });

  it('signed out on another device: my profile is read again, which signs this app out', async () => {
    client.setQueryData(queryKeys.myProfile('me'), { id: 'me' });
    await start();
    server.refuses = 'unauthenticated';
    await wait(60_000);
    expect(refreshed).toContain('profile/me/me');
  });

  it('with no answer it reads nothing and asks every 15 s until one comes', async () => {
    client.setQueryData(queryKeys.myProfile('me'), { id: 'me' });
    await start();
    server.refuses = 'network';
    await wait(90_000);
    expect([server.asks, server.reads, refreshed]).toEqual([3, [], []]);
    server.refuses = null;
    await wait(75_000);
    expect(server.asks).toBe(5);
  });

  it('a question that is never answered is given up, and asked again', async () => {
    await start();
    server.onAsk = () => new Promise(() => undefined);
    app.change('active');
    await wait(1000);
    expect(server.asks).toBe(1);
    server.onAsk = () => undefined;
    server.lists = 'other';
    client.setQueryData(queryKeys.inbox, []);
    await wait(60_000);
    expect(server.asks).toBeGreaterThan(1);
    expect(refreshed).toContain('inbox');
  });

  it('back from a time away without an answer: the next one counts as the return', async () => {
    await start();
    server.refuses = 'network';
    app.change('active');
    await wait(0);
    expect(refreshed).toEqual([]);
    server.refuses = null;
    await wait(15_000);
    expect(refreshed).toContain('link-asks');
    refreshed.length = 0;
    await wait(60_000);
    expect(refreshed).not.toContain('link-asks');
  });

  it('a screen that comes into view while a slow answer is on its way asks once more after it', async () => {
    await start();
    await wait(60_000);
    server.asks = 0;
    server.onAsk = () => new Promise((resolve) => setTimeout(resolve, 5000));
    app.change('active');
    await wait(1000);
    checkForChanges();
    await wait(2000);
    checkForChanges();
    await wait(10_000);
    expect(server.asks).toBe(2);
  });

  it('nobody looking, or no network: no question until the return', async () => {
    await start();
    app.change('background');
    await wait(300_000);
    expect(server.asks).toBe(0);
    app.change('active');
    await wait(0);
    expect(server.asks).toBe(1);
    onlineManager.setOnline(false);
    await wait(300_000);
    expect(server.asks).toBe(1);
    onlineManager.setOnline(true);
    await wait(0);
    expect(server.asks).toBe(2);
  });
});

describe('the channel', () => {
  it('a refused join is tried again after 2 s, then 5 s; joined, it catches up', async () => {
    server.refuse = 4; // both listeners, twice
    stop = startRealtime('me', client);
    await wait(0);
    expect(status()).toBe('down');
    await wait(2000);
    expect([server.joins, status()]).toEqual([4, 'down']);
    await wait(4999);
    expect(server.joins).toBe(4);
    await wait(1);
    expect([server.joins, status()]).toEqual([6, 'live']);
    expect(server.asks).toBe(2); // at the start, and now
  });

  it('while it rejoins by itself it polls every 15 s, and catches up when it is back', async () => {
    await start();
    server.status = 'waiting';
    await wait(5000);
    expect([status(), server.joins]).toEqual(['down', 2]);
    await wait(30_000);
    expect(server.asks).toBe(2);
    server.status = 'live';
    await wait(5000);
    expect(status()).toBe('live');
    expect(server.asks).toBe(3);
  });

  it('closed by the server, it is opened again', async () => {
    await start();
    server.status = 'closed';
    await wait(5000);
    expect([status(), server.joins]).toEqual(['live', 4]);
  });

  it('live, it still catches up every minute; stopped, nothing runs', async () => {
    await start();
    await wait(60_000);
    expect(server.asks).toBe(1);
    stop();
    expect(status()).toBe('off');
    await wait(120_000);
    expect(server.asks).toBe(1);
  });
});
