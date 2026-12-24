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
  /** After it, where the lock also keeps the app out of screenshots (Android, engine.ts). */
  noScreenshots: (sub: string) => `${sub}. Screenshots are off while it is on.`,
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
 * Two clocks, read together. `wall`: the time of day, which whoever holds the phone can set back.
 * `run`: only ever runs forward (performance.now()); on Android it stands still while the phone sleeps.
 */
export type Moment = { wall: number; run: number };

/** The two drift apart by less than this when nobody set the time (the network corrects it a little). */
const DRIFT_MS = 2000;

/**
 * open: the app shows. covered: it is on its way out (the app switcher takes its picture) or comes
 * back in time. locked: only the owner of the phone opens it.
 */
export type LockState = { phase: 'open' | 'covered' | 'locked'; left: Moment | null };

/** At the start of the app. */
export const startState = (on: boolean): LockState => ({ phase: on ? 'locked' : 'open', left: null });

/** Less than a minute by both clocks, and the time of day was not set back meanwhile. */
function backInTime(left: Moment, now: Moment): boolean {
  const wall = now.wall - left.wall;
  const run = now.run - left.run;
  return wall < LOCK_AFTER_MS && run < LOCK_AFTER_MS && wall >= run - DRIFT_MS;
}

/** The app left the front, or came back to it. */
export function lockNext(state: LockState, on: boolean, inFront: boolean, now: Moment): LockState {
  if (!on) return state.phase === 'open' && state.left === null ? state : { phase: 'open', left: null };
  if (state.phase === 'locked') return state;
  if (!inFront) return state.left === null ? { phase: 'covered', left: now } : state;
  if (state.left === null) return state;
  return { phase: backInTime(state.left, now) ? 'open' : 'locked', left: null };
}
