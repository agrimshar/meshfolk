// What a sign-out leaves in the app's own storage. A phone is a Map; a restart is the module loaded again.
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ disk: new Map<string, string>(), ms: 0 }));

vi.mock('@react-native-async-storage/async-storage', () => {
  const wait = () => new Promise<void>((resolve) => (phone.ms ? setTimeout(resolve, phone.ms) : resolve()));
  return {
    default: {
      getItem: async (key: string) => (await wait(), phone.disk.get(key) ?? null),
      setItem: async (key: string, value: string) => (await wait(), void phone.disk.set(key, value)),
      removeItem: async (key: string) => (await wait(), void phone.disk.delete(key)),
      getAllKeys: async () => (await wait(), [...phone.disk.keys()]),
    },
  };
});
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const app = async () => {
  vi.resetModules();
  return import('./store');
};
const later = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  phone.disk.clear();
  phone.ms = 0;
});

describe('signing out', () => {
  it('takes the drafts of screens that were not opened in this run, and nothing else', async () => {
    phone.disk.set('meshfolk-local:introduce-draft', '"Noor just left her husband"');
    phone.disk.set('meshfolk-local:last-place', '"room 4"');
    phone.disk.set('meshfolk-theme', 'dark');
    const { createStore, clearLocalStores } = await app();
    const place = createStore<string | null>(null, { persistKey: 'last-place' });
    await place.ready;
    expect(place.get()).toBe('room 4');
    phone.ms = 5;
    // Still being saved as they leave.
    for (const room of ['room 5', 'room 6', 'room 7']) place.set(room);
    const done = clearLocalStores();
    expect(place.get()).toBeNull();
    await done;
    expect([...phone.disk]).toEqual([['meshfolk-theme', 'dark']]);
  });

  it.each([0, 5])('a screen that opens at that moment finds nothing, and what the next person writes stays (storage takes %i ms)', async (ms) => {
    phone.ms = ms;
    phone.disk.set('meshfolk-local:introduce-draft', '"private"');
    phone.disk.set('meshfolk-local:people-sort', '"name"');
    const { createStore, clearLocalStores } = await app();
    const sort = createStore('recent', { persistKey: 'people-sort' });
    sort.set('name');
    void clearLocalStores();
    const draft = createStore<string | null>(null, { persistKey: 'introduce-draft' });
    sort.set('strongest');
    await draft.ready;
    expect(draft.get()).toBeNull();
    draft.set('mine');
    await later();
    expect([...phone.disk].sort()).toEqual([
      ['meshfolk-local:introduce-draft', '"mine"'],
      ['meshfolk-local:people-sort', '"strongest"'],
    ]);
  });
});

it('a value set before the saved one was read wins', async () => {
  phone.ms = 5;
  phone.disk.set('meshfolk-local:adult', 'true');
  const { createStore } = await app();
  const adult = createStore<boolean | null>(null, { persistKey: 'adult' });
  adult.set(false);
  await adult.ready;
  await later();
  expect(adult.get()).toBe(false);
  expect(phone.disk.get('meshfolk-local:adult')).toBe('false');
});

it('words that were changed or signed out are gone from memory, whatever the store', async () => {
  setFlagsFromString('--expose_gc');
  const collect = runInNewContext('gc') as () => void;
  const { createStore, clearLocalStores } = await app();
  for (const options of [{}, { persistKey: 'draft' }]) {
    const draft = createStore<{ words: string }>({ words: '' }, options);
    const refs = ['D', 'De', 'Dear'].map((words) => {
      const typed = { words };
      draft.set(() => typed);
      return new WeakRef(typed);
    });
    const alive = async () => {
      await later(5);
      collect();
      return refs.filter((ref) => ref.deref()).length;
    };
    await draft.ready;
    expect(await alive()).toBe(1);
    await clearLocalStores();
    expect(await alive()).toBe(0);
  }
});

it('a change made before the saved value was read is made to the saved value', async () => {
  phone.ms = 5;
  phone.disk.set('meshfolk-local:seen', '["Omar"]');
  const { createStore } = await app();
  const seen = createStore<string[]>([], { persistKey: 'seen' });
  seen.set((all) => [...all, 'Pia']);
  expect(seen.get()).toEqual(['Pia']);
  await seen.ready;
  expect(seen.get()).toEqual(['Omar', 'Pia']);
  await later();
  expect(phone.disk.get('meshfolk-local:seen')).toBe('["Omar","Pia"]');
});
