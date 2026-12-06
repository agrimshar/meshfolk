// Bump (bump handoff): two people tap Bump on Meet and fist-bump their phones. Each phone feels
// the jolt with its own accelerometer, thumps at once, and asks the server (api.bumpConnect),
// which pairs two bumps that arrive within 1.5 seconds. The phones never talk to each other.
//
// This file: the constants, the copy, the guarded sensor import and the detector. The state
// machine is useBump.ts; the pill BumpPill.tsx; the shockwave and the discs BumpImpact.tsx.
import { Platform } from 'react-native';

import type { ApiErrorCode, BumpResult, RedeemResult } from '@/lib/api.types';

/** The kill switch: false hides Bump everywhere. */
export const BUMP_ENABLED = true;
/**
 * The jolt threshold, in g per sample: the change of the acceleration's magnitude from one
 * sample to the next. Set from the phone readings of Gate 0 (/dev/bump). 0 hides Bump.
 */
// iOS 0.86: 1.3 x 0.66, the highest walking peak measured on 6 December 2026 (11 seconds on one
// iPhone; a 30 second walk on a second iPhone peaked at 0.19). Firm fist bumps read 0.9 to 6.4.
// 7 of 9 reached it on each of two iPhones, under the handoff's 9 of 10; the owner accepted the
// value that day. Android: not measured, so hidden.
export const T = Platform.select({ ios: 0.86, android: 0, default: 0 });
/** Armed this long, then back to idle with no message. */
export const ARM_MS = 10_000;
/** Listen this long after the arming haptic, so its motor does not cross T. */
export const LISTEN_DELAY_MS = 200;
/** No match this long after the impact: "No match this time". */
export const FIND_MS = 3_000;
/** At most one fire this often. */
export const DEBOUNCE_MS = 1_500;
/** After a `waiting` reply, ask bumpStatus() this long after it. */
export const POLL_MS = [300, 700, 1200, 2000, 2800];
/** Accelerometer interval: about 100 Hz. */
export const SAMPLE_MS = 10;

// expo-sensors is a native module. The TestFlight build already out does not contain it, and
// expo-updates can push this JavaScript to that build. Never import it at the top level.
type Acc = typeof import('expo-sensors').Accelerometer;
let acc: Acc | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  acc = require('expo-sensors').Accelerometer as Acc;
} catch {
  acc = null;
}
export const Accelerometer = acc;

/**
 * Development only: with EXPO_PUBLIC_BUMP_SIM=1, Bump shows without a sensor or a threshold
 * (a simulator), and a long press on the armed pill fires as a bump would. `__DEV__` is a
 * build-time constant, so a production bundle holds false here and nothing else.
 */
export const BUMP_SIM: boolean = __DEV__ && process.env.EXPO_PUBLIC_BUMP_SIM === '1';

export async function bumpAvailable(): Promise<boolean> {
  if (!BUMP_ENABLED || Platform.OS === 'web') return false;
  if (__DEV__ && BUMP_SIM) return true;
  if (!Accelerometer || !T) return false;
  try {
    return await Accelerometer.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Returns a function to call with each sample (x, y, z in g). True when the jerk (the change
 * of the magnitude since the last sample) reaches `threshold`. The first sample never fires.
 */
export function createDetector(threshold: number) {
  let prev: number | null = null;
  return (x: number, y: number, z: number): boolean => {
    const m = Math.sqrt(x * x + y * y + z * z);
    const j = prev === null ? 0 : Math.abs(m - prev); // not scaled by the sample time: an impact is a one-sample spike
    prev = m;
    return j >= threshold;
  };
}

/** A server reply: a match to show (any outcome but `waiting`), or null to keep waiting. */
export function bumpMatch(result: BumpResult): RedeemResult | null {
  return result.outcome === 'waiting' ? null : result;
}

/** Where a failed bumpConnect() leaves the pill. */
export function bumpErrorStage(code: ApiErrorCode): 'limited' | 'miss' {
  return code === 'rate_limited' ? 'limited' : 'miss';
}

export const bumpCopy = {
  /** The pill at rest. */
  pill: 'Bump',
  pillLabel: 'Bump phones to connect',
  /** The pill while armed. */
  armed: 'Bump now',
  armedCaption: 'Hold your phone and fist-bump theirs.',
  /** No match 3 seconds after the impact, or the request failed. */
  miss: 'No match this time.',
  tryAgain: 'Try again',
  scan: 'Scan',
  /** bumpConnect() answered rate_limited. */
  limited: 'Too many bumps. Scan their code for now.',
  /** Said by a screen reader when the stage changes. */
  announceArmed: 'Bump armed',
  announceMiss: 'No match this time',
} as const;
