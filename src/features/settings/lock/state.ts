// App lock's two stores: is it on, and is the app open now. A file of their own, so that a screen
// behind the lock can ask without the sign-in code of hooks.ts coming along.
import { useSyncExternalStore } from 'react';

import { createStore } from '@/lib/store';

import { startState, type LockState } from './model';

/** Belongs to this phone and to this sign-in: signing out turns it off. */
export const settingStore = createStore(false, { persistKey: 'app-lock' });
export const stateStore = createStore<LockState>(startState(false));

/**
 * Does the person who holds the phone see the app? False while App lock stands in front of it.
 * Whatever counts as "in front" asks this too (features/meet/useActiveFocus): behind the lock no
 * camera reads a code and nothing is marked read.
 */
export const isAppOpen = (): boolean => !settingStore.get() || stateStore.get().phase === 'open';

/** Calls `listener` each time that changes. */
export function onAppOpen(listener: (open: boolean) => void): () => void {
  let known = isAppOpen();
  const look = () => {
    const open = isAppOpen();
    if (open !== known) listener((known = open));
  };
  const stops = [settingStore.subscribe(look), stateStore.subscribe(look)];
  return () => stops.forEach((stop) => stop());
}

export function useAppOpen(): boolean {
  return useSyncExternalStore(onAppOpen, isAppOpen, () => true);
}
