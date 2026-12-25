import { notifyManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Message } from './api.types';
import { addOlderMessages, keepNewestMessages, loadMessages, MESSAGES_PAGE, upsertMessages, type ChatMessages } from './cache';
import { queryKeys } from './queryKeys';

const message = (id: number): Message => ({
  id, conversation_id: 'chat', sender_id: 'sam', kind: 'text', body: `Line ${id}`, client_id: null, created_at: '2026-12-24T10:00:00Z',
});
const key = queryKeys.messages('chat');
const tick = () => new Promise((done) => setTimeout(done, 5));

/** The server: messages 1 to `newest`, less the hidden ones. It reads when it is asked, and answers when it is let. */
let newest: number;
let hidden: Set<number>;
let asked: (number | undefined)[];
let held: (() => void)[] | null;
const read = (before: number | undefined) => {
  asked.push(before);
  const page: Message[] = [];
  for (let id = Math.min(newest, (before ?? Infinity) - 1); id > 0 && page.length < MESSAGES_PAGE; id -= 1) if (!hidden.has(id)) page.push(message(id));
  return new Promise<Message[]>((answer) => (held ? held.push(() => answer(page)) : answer(page)));
};

let client: QueryClient;
let drawn: number[][];
const ids = () => client.getQueryData<ChatMessages>(key)?.list.map((m) => m.id);
/** 1 to `to`, newest first. */
const down = (from: number, to = 1) => Array.from({ length: from - to + 1 }, (_, i) => from - i);

/** The chat on screen: told as useQuery is told, it draws what is here by then. Returns what closes it. */
const open = () => {
  const screen = new QueryObserver<ChatMessages>(client, { queryKey: key, queryFn: () => loadMessages(client, 'chat', read) });
  const draw = () => {
    const { data } = screen.getCurrentResult();
    if (data) drawn.push(data.list.map((m) => m.id));
  };
  return screen.subscribe(notifyManager.batchCalls(draw));
};
const scrollUp = async (before: number) => addOlderMessages(client, 'chat', before, await read(before));

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  newest = 3;
  hidden = new Set();
  asked = [];
  held = null;
  drawn = [];
});

describe('a message that comes while the chat is read', () => {
  it('stays when the answer is older than it', async () => {
    open();
    await tick();
    held = [];
    void client.refetchQueries({ queryKey: key });
    await tick();
    newest = 4;
    upsertMessages(client, 'chat', [message(4)]);
    expect(ids()).toEqual([4, 3, 2, 1]);
    held[0]();
    await tick();
    expect(ids()).toEqual([4, 3, 2, 1]);
    // Not even for one frame.
    const from = drawn.findIndex((list) => list[0] === 4);
    expect(from).toBeGreaterThan(0);
    expect(drawn.slice(from).every((list) => list[0] === 4)).toBe(true);
  });

  it('is there after the first read', async () => {
    held = [];
    open();
    await tick();
    newest = 4;
    upsertMessages(client, 'chat', [message(4)]);
    held[0]();
    await tick();
    expect(ids()).toEqual([4, 3, 2, 1]);
    expect(drawn[0]).toEqual([4, 3, 2, 1]);
  });

  it('is there once when the answer has it too', async () => {
    held = [];
    open();
    await tick();
    upsertMessages(client, 'chat', [message(3)]);
    held[0]();
    await tick();
    expect(ids()).toEqual([3, 2, 1]);
  });

  it('leaves alone a chat that nobody has opened', () => {
    upsertMessages(client, 'chat', [message(4)]);
    expect(client.getQueryState(key)).toBeUndefined();
  });
});

describe('what a read asks for', () => {
  it('the newest page alone, however many are here', async () => {
    newest = 200;
    open();
    await tick();
    await scrollUp(151);
    await scrollUp(101);
    expect(ids()).toEqual(down(200, 51));
    newest = 203;
    asked = [];
    await client.refetchQueries({ queryKey: key });
    expect(asked).toEqual([undefined]);
    expect(ids()).toEqual(down(203, 51));
    expect(client.getQueryData<ChatMessages>(key)?.older).toBe(true);
  });

  it('back to the last answer when more than a page is new, so that none is missing', async () => {
    newest = 200;
    open();
    await tick();
    await scrollUp(151);
    // Live updates were down for 101 to 290, and are back for the last one.
    newest = 290;
    upsertMessages(client, 'chat', [message(290)]);
    asked = [];
    await client.refetchQueries({ queryKey: key });
    expect(asked).toEqual([undefined, 241]);
    expect(ids()).toEqual(down(290, 101));
  });

  it('one page after weeks away: a thread that starts at the newest', async () => {
    newest = 60;
    const close = open();
    await tick();
    await scrollUp(11);
    expect(client.getQueryData<ChatMessages>(key)?.older).toBe(false);
    close();
    keepNewestMessages(client, 'chat');
    expect(ids()).toEqual(down(60, 11));
    newest = 5000;
    asked = [];
    open();
    await tick();
    expect(asked).toEqual([undefined]);
    expect(ids()).toEqual(down(5000, 4951));
    expect(client.getQueryData<ChatMessages>(key)?.older).toBe(true);
  });

  it('after a block every message that was here: the hidden ones are gone, older ones too', async () => {
    newest = 120;
    open();
    await tick();
    await scrollUp(71);
    await scrollUp(21);
    hidden = new Set([119, 30, 7]);
    asked = [];
    await client.invalidateQueries({ queryKey: queryKeys.messagesAll });
    expect(asked).toEqual([undefined, 70, 19]);
    expect(ids()).toEqual(down(120).filter((id) => !hidden.has(id)));
  });
});

describe('older pages', () => {
  it('one that comes after the list was cut is not put behind a gap', async () => {
    newest = 200;
    open();
    await tick();
    addOlderMessages(client, 'chat', 101, down(100, 51).map(message));
    expect(ids()).toEqual(down(200, 151));
  });

  it('stay while the chat is open somewhere', async () => {
    newest = 80;
    open();
    await tick();
    await scrollUp(31);
    keepNewestMessages(client, 'chat');
    expect(ids()).toEqual(down(80));
  });
});

it('a live message does not hide that a chat is due for a read', async () => {
  const close = open();
  await tick();
  close();
  const { dataUpdatedAt } = client.getQueryState(key)!;
  await tick();
  void client.invalidateQueries({ queryKey: key, refetchType: 'none' });
  // 4 was missed.
  upsertMessages(client, 'chat', [message(5)]);
  expect(client.getQueryState(key)).toMatchObject({ dataUpdatedAt, isInvalidated: true });
  newest = 5;
  open();
  await tick();
  expect(ids()).toEqual([5, 4, 3, 2, 1]);
});
