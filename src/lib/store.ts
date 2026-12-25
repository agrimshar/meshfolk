// A tiny external store for app state that is not server data (drafts, the Connected popup,
// the pending /c/<token>, the guided tour's step). Server data lives in TanStack Query only.
//
// createStore(initial, { persistKey }) keeps the value in memory and, with persistKey, in
// AsyncStorage (localStorage on web) so it survives an app restart. Signing out clears every one
// (clearLocalStores, called by src/features/auth/forget.ts), also the saved value of a store whose
// screen was not opened in this run: a route's module, and so its store, loads with its first screen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { createSlot, type Slot } from './slot';

const storage = Platform.OS === 'web' && typeof window === 'undefined' ? null : AsyncStorage;
/** Every saved value starts with this; so does the last notification seen (src/lib/realtime/feed.ts). */
const PREFIX = 'meshfolk-local:';

export type Store<T> = {
  get: () => T;
  set: (next: T | ((current: T) => T)) => void;
  /** Resolves once the saved value is gone from the device too. */
  reset: () => Promise<void>;
  subscribe: (listener: () => void) => () => void;
  /** Resolves once a persisted value has been read back (immediately without persistKey). */
  ready: Promise<void>;
};

const registry: Store<unknown>[] = [];
/** The keys whose store is in memory, and clears itself. */
const loaded = new Set<string>();
/** A sign-out is taking away the rest. A store that loads meanwhile waits, then finds nothing. */
let clearing: Promise<void> = Promise.resolve();

export function createStore<T>(initial: T, options: { persistKey?: string } = {}): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  /** Nothing is saved, or it was read, or replaced before that: what is saved no longer counts. */
  let settled = !options.persistKey;
  /** Changes made before the saved value was read. They are made again to that one. */
  let early: ((current: T) => T)[] = [];
  /** The changes go too: each holds on to the words it was made with. */
  const settle = () => {
    settled = true;
    early = [];
  };

  const key = options.persistKey ? PREFIX + options.persistKey : null;
  const slot: Slot = createSlot(key ? storage : null, key ?? '');
  if (key) loaded.add(key);
  /** In the order they were asked for. The text is made now: the value may move on. */
  const save = (text: string | null) => (key ? clearing.then(() => slot.write(() => text)).catch(() => undefined) : Promise.resolve());

  const store: Store<T> = {
    get: () => value,
    set(next) {
      const change = typeof next === 'function' ? (next as (c: T) => T) : null;
      if (!change) settle();
      else if (!settled) early.push(change);
      value = change ? change(value) : (next as T);
      void save(JSON.stringify(value));
      emit();
    },
    reset() {
      settle();
      value = initial;
      const gone = save(null);
      emit();
      return gone;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ready: key
      ? clearing
          .then(() => slot.read())
          .then((raw) => {
            const changes = early;
            early = [];
            // A set() before the read finished wins over the stored value.
            if (!raw || settled) return;
            value = changes.reduce((current, change) => change(current), JSON.parse(raw) as T);
            if (changes.length > 0) void save(JSON.stringify(value));
            emit();
          })
          .finally(() => (settled = true))
          .catch(() => undefined)
      : Promise.resolve(),
  };
  registry.push(store as Store<unknown>);
  return store;
}

/** Read a store in a component; re-renders when it changes. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** Sign out: forget every local draft and pending value, in memory at once and then on this device. */
export function clearLocalStores(): Promise<void> {
  const own = registry.map((store) => store.reset());
  const mine = new Set(loaded);
  clearing = (async () => {
    const keys = (await storage?.getAllKeys()) ?? [];
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && !mine.has(key)).map((key) => storage?.removeItem(key)));
    await Promise.all(own);
  })().catch(() => undefined);
  return clearing;
}
