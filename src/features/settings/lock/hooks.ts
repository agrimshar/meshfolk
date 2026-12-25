// App lock: the phone's own lock in front of the app, for those who want it. The setting belongs
// to this phone and to this sign-in: signing out turns it off.
//
// useAppLockRead()     The gate (app/_layout.tsx) waits for it, so a locked app never shows first.
// useAppLock()         For <AppLock>, once at the root: { phase, unlock(), signOut(), busy }. Locked at
//                      the start of the app and after a minute away; covered as it leaves the front.
//                      It asks by itself once each time it locks; after that the button does. While it is
//                      on, Android keeps the app out of its switcher and out of screenshots.
//                      Behind it the app is not in front: state.ts.
// useAppLockSetting()  The row in Settings: null where the phone cannot (the web, Expo Go), else
//                      { on, sub, disabled, toggle() }. Turning it on or off asks for the unlock.
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';

import { holdPopups } from '@/components/openPopups';
import { signOut } from '@/features/auth/signIn';
import { useStore } from '@/lib/store';

import { lockEngine } from './engine';
import { lockCopy, lockNext, startState, type LockState } from './model';
import { settingStore, stateStore } from './state';
import type { LockMethod } from './types';

const settingRead = settingStore.ready.then(() => {
  if (lockEngine) stateStore.set(startState(settingStore.get()));
});

/** False until the setting has been read from the phone. */
export function useAppLockRead(): boolean {
  const [read, setRead] = useState(lockEngine === null);
  useEffect(() => {
    void settingRead.then(() => setRead(true));
  }, []);
  return read;
}

/** The system's question. A phone whose own lock was taken away since: the app opens, the setting goes. */
async function openWithPhone(): Promise<void> {
  if (!lockEngine) return;
  const method = await lockEngine.method();
  if (method && !(await lockEngine.unlock(lockCopy.open))) return;
  if (!method) settingStore.set(false);
  stateStore.set(startState(false));
}

export type AppLockModel = {
  phase: LockState['phase'];
  title: string;
  unlockLabel: string;
  unlock: () => void;
  busy: boolean;
  signOutLabel: string;
  signOut: () => void;
};

export function useAppLock(): AppLockModel {
  const on = useStore(settingStore);
  const state = useStore(stateStore);
  const open = useMutation({ mutationFn: openWithPhone });
  const { mutate, isPending } = open;
  const locked = state.phase === 'locked';

  useEffect(() => {
    if (!lockEngine) return undefined;
    const follow = (next: string) => {
      const now = { wall: Date.now(), run: performance.now() };
      stateStore.set((s) => lockNext(s, settingStore.get(), next === 'active', now));
    };
    const subscription = AppState.addEventListener('change', follow);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    // Without a window (the app is on its way out) it fails, and the next return says it again.
    const hide = () => {
      if (AppState.currentState === 'active') lockEngine?.hideScreen?.(on).catch(() => undefined);
    };
    hide();
    const subscription = AppState.addEventListener('change', hide);
    return () => subscription.remove();
  }, [on]);

  useEffect(() => {
    if (state.phase !== 'open') Keyboard.dismiss();
    holdPopups(locked);
  }, [state.phase, locked]);

  // Once for each time it locks, and only in front: the system refuses the question before that.
  const asked = useRef<LockState | null>(null);
  useEffect(() => {
    if (!locked) return undefined;
    const ask = () => {
      if (AppState.currentState !== 'active' || asked.current === state) return;
      asked.current = state;
      mutate();
    };
    ask();
    const subscription = AppState.addEventListener('change', ask);
    return () => subscription.remove();
  }, [locked, state, mutate]);

  return {
    phase: on ? state.phase : 'open',
    title: lockCopy.title,
    unlockLabel: lockCopy.unlock,
    unlock: () => {
      if (!isPending) mutate();
    },
    busy: isPending,
    signOutLabel: lockCopy.signOut,
    signOut: () => void signOut(),
  };
}

export type AppLockSetting = { on: boolean; sub: string; disabled: boolean; toggle: () => void };

export function useAppLockSetting(): AppLockSetting | null {
  const on = useStore(settingStore);
  const state = useStore(stateStore);
  const [method, setMethod] = useState<LockMethod | null | undefined>(undefined);
  // Read again when the person comes back: they may have set a screen lock meanwhile.
  useEffect(() => {
    let live = true;
    void lockEngine?.method().then((next) => {
      if (live) setMethod(next);
    });
    return () => {
      live = false;
    };
  }, [state.phase]);
  const turn = useMutation({
    mutationFn: async (next: boolean) => {
      if (await lockEngine?.unlock(next ? lockCopy.turnOn : lockCopy.turnOff)) settingStore.set(next);
    },
  });
  if (!lockEngine) return null;
  const way = method ? lockCopy.sub(Platform.OS === 'android' ? 'android' : 'ios', method) : '';
  return {
    on,
    sub: method === null ? lockCopy.none : way && lockEngine.hideScreen ? lockCopy.noScreenshots(way) : way,
    disabled: !method && !on,
    toggle: () => {
      if (!turn.isPending) turn.mutate(!on);
    },
  };
}
