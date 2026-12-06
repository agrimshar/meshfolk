// A tiny external store for app state that is not server data (drafts, the Connected popup,
// the pending /c/<token>, the guided tour's step). Server data lives in TanStack Query only.
//
// createStore(initial, { persistKey }) keeps the value in memory and, with persistKey, in
// AsyncStorage (localStorage on web) so it survives an app restart. Every persisted store is
// registered and cleared on sign out (clearLocalStores, called from src/features/auth/session.tsx).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

export type Store<T> = {
  get: () => T;
  set: (next: T | ((current: T) => T)) => void;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
  /** Resolves once a persisted value has been read back (immediately without persistKey). */
  ready: Promise<void>;
};

const registry: Store<unknown>[] = [];

export function createStore<T>(initial: T, options: { persistKey?: string } = {}): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  const key = options.persistKey ? `meshfolk-local:${options.persistKey}` : null;
  const emit = () => listeners.forEach((l) => l());
  const save = () => {
    if (!key || isServer) return;
    void AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => undefined);
  };
  let touched = false;

  const ready: Promise<void> =
    key && !isServer
      ? AsyncStorage.getItem(key)
          .then((raw) => {
            // A set() before the read finished wins over the stored value.
            if (raw && !touched) {
              value = JSON.parse(raw) as T;
              emit();
            }
          })
          .catch(() => undefined)
      : Promise.resolve();

  const store: Store<T> = {
    get: () => value,
    set(next) {
      touched = true;
      value = typeof next === 'function' ? (next as (c: T) => T)(value) : next;
      save();
      emit();
    },
    reset() {
      touched = true;
      value = initial;
      if (key && !isServer) void AsyncStorage.removeItem(key).catch(() => undefined);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ready,
  };
  registry.push(store as Store<unknown>);
  return store;
}

/** Read a store in a component; re-renders when it changes. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** Sign out: forget every local draft and pending value on this device. */
export function clearLocalStores() {
  for (const store of registry) store.reset();
}
