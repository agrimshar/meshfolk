// App lock: its words, and when it closes. Pure.
import type { LockMethod } from './types';

/** Away for less than this, the app is still open when the person comes back: they only looked something up. */
export const LOCK_AFTER_MS = 60 * 1000;

const WAY: Record<'ios' | 'android', Record<LockMethod, string>> = {
  ios: { face: 'Face ID', finger: 'Touch ID', code: "your phone's code" },
  android: { face: 'your face', finger: 'your fingerprint', code: "your phone's code" },
};

export const lockCopy = {
  /** The row in Settings. */
  sub: (os: 'ios' | 'android', method: LockMethod) => `Open meshfolk with ${WAY[os][method]}`,
  none: 'Set a screen lock on your phone first',
  /** In the system's own question. */
  turnOn: 'Turn on App lock',
  turnOff: 'Turn off App lock',
  open: 'Open meshfolk',
  title: 'meshfolk is locked',
  unlock: 'Unlock',
  signOut: 'Sign out',
} as const;

/**
 * open: the app shows. covered: it is on its way out (the app switcher takes its picture) or comes
 * back in time. locked: only the owner of the phone opens it.
 */
export type LockState = { phase: 'open' | 'covered' | 'locked'; leftAt: number | null };

/** At the start of the app. */
export const startState = (on: boolean): LockState => ({ phase: on ? 'locked' : 'open', leftAt: null });

/** The app left the front, or came back to it. */
export function lockNext(state: LockState, on: boolean, inFront: boolean, now: number): LockState {
  if (!on) return state.phase === 'open' && state.leftAt === null ? state : { phase: 'open', leftAt: null };
  if (state.phase === 'locked') return state;
  if (!inFront) return state.leftAt === null ? { phase: 'covered', leftAt: now } : state;
  if (state.leftAt === null) return state;
  // A clock that was set back counts as long ago.
  const away = now - state.leftAt;
  return { phase: away >= 0 && away < LOCK_AFTER_MS ? 'open' : 'locked', leftAt: null };
}
