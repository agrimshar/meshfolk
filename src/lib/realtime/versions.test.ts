// Which lists a check fetches again, against a query cache like the app's.
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Versions } from '../api.types';
import { queryKeys } from '../queryKeys';
import { createVersionedLists, type VersionedLists } from './versions';

let client: QueryClient;
let lists: VersionedLists;
let network: string[];
let reads: number;
let answer: () => Promise<string[]>;

const at = (more: Partial<Versions> = {}): Versions => ({ network: 'n1', chats: 'c1', inbox: 'i1', profile: 'p1', notifications: 0, ...more });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** What one check fetches: the lists that changed, and how often the network list was read for it. */
async function check(versions: Versions, starting = false) {
  reads = 0;
  lists.answered(versions);
  const changed = [...lists.refresh({ starting })];
  await wait(0);
  return { changed, reads };
}
const show = () =>
  new QueryObserver(client, {
    queryKey: queryKeys.network,
    queryFn: () => ((reads += 1), answer()),
    staleTime: Infinity,
    retry: false,
  }).subscribe(() => undefined);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z') });
  client = new QueryClient();
  network = ['sam'];
  reads = 0;
  answer = async () => [...network];
  lists = createVersionedLists(client, 'me');
});
afterEach(() => {
  lists.stop();
  client.clear();
  vi.useRealTimers();
});

describe('a check', () => {
  it('at a start leaves a list that just loaded alone, reads it at the next check, and then only when it changed', async () => {
    show();
    await wait(0);
    expect(reads).toBe(1);
    expect(await check(at(), true)).toEqual({ changed: ['network'], reads: 0 });
    await wait(60_000);
    expect(await check(at())).toEqual({ changed: ['network'], reads: 1 });
    await wait(60_000);
    expect(await check(at())).toEqual({ changed: [], reads: 0 });
    network = ['sam', 'priya'];
    expect(await check(at({ network: 'n2' }))).toEqual({ changed: ['network'], reads: 1 });
    expect(await check(at({ network: 'n2' }))).toEqual({ changed: [], reads: 0 });
  });

  it('knows a list that first loads after an answer', async () => {
    lists.answered(at());
    show();
    await wait(0);
    await wait(60_000);
    expect(await check(at())).toEqual({ changed: [], reads: 0 });
  });

  it('reads nothing for a list no screen has asked for, and a list off screen when it is next shown', async () => {
    expect(await check(at())).toEqual({ changed: [], reads: 0 });
    lists.answered(at());
    const hide = show();
    await wait(0);
    hide();
    expect(await check(at({ network: 'n2' }))).toEqual({ changed: ['network'], reads: 0 });
    show();
    await wait(0);
    expect(reads).toBe(1);
    expect(await check(at({ network: 'n2' }))).toEqual({ changed: [], reads: 0 });
  });

  it('a list that something here wrote to, or an event fetched again, is read once more', async () => {
    lists.answered(at());
    show();
    await wait(0);
    client.setQueryData(queryKeys.network, ['sam', 'leo']);
    await wait(60_000);
    expect(await check(at())).toEqual({ changed: ['network'], reads: 1 });
    // An event brings Priya; she is gone again before the next check, so the version is the old one.
    network = ['sam', 'priya'];
    await client.invalidateQueries({ queryKey: queryKeys.network });
    network = ['sam'];
    await wait(60_000);
    expect(await check(at())).toEqual({ changed: ['network'], reads: 1 });
    expect(client.getQueryData(queryKeys.network)).toEqual(['sam']);
  });

  it('starts over a fetch that began before the answer, and joins one that began after it', async () => {
    lists.answered(at());
    show();
    await wait(0);
    answer = () => new Promise((resolve) => setTimeout(() => resolve([...network]), 500));
    void client.invalidateQueries({ queryKey: queryKeys.network });
    expect((await check(at({ network: 'n2' }))).reads).toBe(1);
    await wait(500);
    lists.answered(at({ network: 'n3' }));
    void client.invalidateQueries({ queryKey: queryKeys.network });
    expect((await check(at({ network: 'n3' }))).reads).toBe(0);
    await wait(500);
    expect(await check(at({ network: 'n3' }))).toEqual({ changed: [], reads: 0 });
  });

  it('tries a list again that could not load', async () => {
    answer = () => Promise.reject(new Error('down'));
    show();
    await wait(0);
    answer = async () => [...network];
    expect((await check(at())).reads).toBe(1);
    expect(client.getQueryData(queryKeys.network)).toEqual(['sam']);
  });
});

describe('after a restart', () => {
  const restart = async () => {
    const saved = [queryKeys.network, queryKeys.versions].map((key) => [key, client.getQueryState(key)!] as const);
    lists.stop();
    client = new QueryClient();
    await wait(5000);
    for (const [key, state] of saved) client.setQueryData(key, state.data, { updatedAt: state.dataUpdatedAt });
    lists = createVersionedLists(client, 'me');
    reads = 0;
    show();
    await wait(0);
  };

  it('reads nothing when nothing changed while the app was closed, else only what did', async () => {
    lists.answered(at());
    show();
    await wait(0);
    await restart();
    expect(await check(at(), true)).toEqual({ changed: [], reads: 0 });
    await restart();
    expect(await check(at({ network: 'n2' }), true)).toEqual({ changed: ['network'], reads: 1 });
  });

  it('reads a saved list whose version is not known at once', async () => {
    show();
    await wait(0);
    await restart();
    expect(await check(at(), true)).toEqual({ changed: ['network'], reads: 1 });
  });
});

it('when the server does not say what changed, every list is read', async () => {
  lists.answered(at());
  show();
  await wait(0);
  reads = 0;
  expect([...lists.refreshAll()]).toEqual(['network', 'chats', 'inbox', 'profile']);
  await wait(0);
  expect(reads).toBe(1);
});
