// App lock: the phone's own lock in front of the app, for those who want it. The setting belongs
// to this phone and to this sign-in: signing out turns it off.
//
// useAppLockRead()     The gate (app/_layout.tsx) waits for it, so a locked app never shows first.
// useAppLock()         For <AppLock>, once at the root: { phase, unlock(), signOut(), busy }. Locked at
//                      the start of the app and after a minute away; covered as it leaves the front.
//                      It asks by itself once each time it locks; after that the button does.
// useAppLockSetting()  The row in Settings: null where the phone cannot (the web, Expo Go), else
//                      { on, sub, disabled, toggle() }. Turning it on or off asks for the unlock.
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';

import { holdPopups } from '@/components/openPopups';
import { signOut } from '@/features/auth/signIn';
import { createStore, useStore } from '@/lib/store';

import { lockEngine } from './engine';
import { lockCopy, lockNext, startState, type LockState } from './model';
import type { LockMethod } from './types';

const settingStore = createStore(false, { persistKey: 'app-lock' });
const stateStore = createStore<LockState>(startState(false));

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
    const follow = (next: string) => stateStore.set((s) => lockNext(s, settingStore.get(), next === 'active', Date.now()));
    const subscription = AppState.addEventListener('change', follow);
    return () => subscription.remove();
  }, []);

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
  return {
    on,
    sub: method ? lockCopy.sub(Platform.OS === 'android' ? 'android' : 'ios', method) : method === null ? lockCopy.none : '',
    disabled: !method && !on,
    toggle: () => {
      if (!turn.isPending) turn.mutate(!on);
    },
  };
}
