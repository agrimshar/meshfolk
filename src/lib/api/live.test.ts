// One private channel for every live listener, against a fake Realtime client.
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { int, object } from '../contract/schema';
import { createContext, type MeshfolkClient } from './context';
import { createLive, type Live, liveTopic } from './live';

const token = (claims: object) => `head.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sign`;

type Status = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

class FakeChannel {
  state = 'closed';
  private hear: (message: { event: string; payload: unknown }) => void = () => undefined;
  private tell: (status: Status) => void = () => undefined;

  constructor(readonly topic: string, readonly options: unknown) {}

  on(_type: string, _filter: unknown, hear: typeof this.hear) {
    this.hear = hear;
    return this;
  }
  subscribe(tell: typeof this.tell) {
    this.state = 'joining';
    this.tell = tell;
    return this;
  }
  answer(status: Status) {
    this.state = { SUBSCRIBED: 'joined', CHANNEL_ERROR: 'errored', TIMED_OUT: 'errored', CLOSED: 'closed' }[status];
    this.tell(status);
  }
  send(event: string, payload: unknown) {
    this.hear({ event, payload });
  }
}

let opened: FakeChannel[];
let removed: FakeChannel[];
let session: { access_token: string } | null;
let live: Live;
const row = object({ id: int(1) });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  opened = [];
  removed = [];
  session = { access_token: token({ sub: 'me', session_id: 'phone' }) };
  const client = {
    auth: { getSession: async () => ({ data: { session } }) },
    realtime: { setAuth: async () => undefined },
    channel: (topic: string, options: unknown) => {
      const channel = new FakeChannel(topic, options);
      opened.push(channel);
      return channel;
    },
    removeChannel: async (channel: FakeChannel) => {
      await settle();
      channel.state = 'closed';
      removed.push(channel);
      return 'ok';
    },
  };
  live = createLive(createContext(client as unknown as MeshfolkClient));
});

/** Listens, and lets the server accept the channel when a new one was opened. */
async function listen(event: string, handler: (value: { id: number }) => void) {
  const listening = live.on(event, row, handler);
  await settle();
  if (opened.at(-1)?.state === 'joining') opened.at(-1)!.answer('SUBSCRIBED');
  return listening;
}

describe('liveTopic', () => {
  it('is me and my session, read from the token, also with a name in any script', () => {
    expect(liveTopic(token({ sub: 'me', session_id: 'phone', user_metadata: { name: 'Zoë 李 ~~~???' } }))).toBe('user:me:phone');
  });

  it('a token without a session has none', () => {
    expect(() => liveTopic(token({ sub: 'me' }))).toThrow('unauthenticated');
  });
});

describe('listening', () => {
  it('two listeners at once share one private channel, and each hears its own event', async () => {
    const [messages, notifications] = [vi.fn(), vi.fn()];
    const both = Promise.all([live.on('message', row, messages), live.on('notification', row, notifications)]);
    await settle();
    expect(live.status()).toBe('waiting');
    opened[0]!.answer('SUBSCRIBED');
    await both;
    expect(opened.map((c) => [c.topic, c.options])).toEqual([['user:me:phone', { config: { private: true } }]]);
    expect(live.status()).toBe('live');

    opened[0]!.send('message', { id: 1 });
    opened[0]!.send('notification', { id: 2, added_later: true });
    opened[0]!.send('plan', { id: 3 }); // a newer server
    expect(messages.mock.calls).toEqual([[{ id: 1 }]]);
    expect(notifications.mock.calls).toEqual([[{ id: 2 }]]);
  });

  it('the channel leaves with the last listener', async () => {
    const heard = vi.fn();
    const first = await listen('message', heard);
    const second = await listen('message', heard);
    await first();
    opened[0]!.send('message', { id: 1 });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(removed).toEqual([]);
    await second();
    await second();
    expect(removed).toEqual([opened[0]]);
    expect(live.status()).toBe('closed');
  });

  it('starting again while the old channel leaves waits for it', async () => {
    const stop = await listen('message', vi.fn());
    void stop();
    const again = live.on('message', row, vi.fn());
    await Promise.resolve();
    expect(opened).toHaveLength(1);
    await vi.waitFor(() => expect(opened).toHaveLength(2));
    expect(removed).toEqual([opened[0]]);
    opened[1]!.answer('SUBSCRIBED');
    await again;
    expect(live.status()).toBe('live');
  });

  it('a refused join fails every listener, leaves nothing behind, and can be tried again', async () => {
    const both = Promise.allSettled([live.on('message', row, vi.fn()), live.on('notification', row, vi.fn())]);
    await settle();
    opened[0]!.answer('CHANNEL_ERROR');
    expect((await both).map((r) => r.status === 'rejected' && r.reason.code)).toEqual(['not_allowed', 'not_allowed']);
    expect(removed).toEqual([opened[0]]);
    expect(live.status()).toBe('closed');
    await listen('message', vi.fn());
    expect(live.status()).toBe('live');
  });

  it('a lost connection is waiting; a channel the server closed is closed, and listening again opens a new one', async () => {
    const stop = await listen('message', vi.fn());
    opened[0]!.answer('CHANNEL_ERROR');
    expect(live.status()).toBe('waiting');
    opened[0]!.answer('SUBSCRIBED');
    expect(live.status()).toBe('live');
    opened[0]!.answer('CLOSED');
    expect(live.status()).toBe('closed');
    const heard = vi.fn();
    await listen('message', heard);
    await stop(); // the old one: nothing left to remove, and the new one stays
    expect(removed).toEqual([]);
    opened[1]!.send('message', { id: 1 });
    expect(heard).toHaveBeenCalledOnce();
  });

  it('signed out: unauthenticated, and no channel', async () => {
    session = null;
    await expect(live.on('message', row, vi.fn())).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(opened).toEqual([]);
  });
});
