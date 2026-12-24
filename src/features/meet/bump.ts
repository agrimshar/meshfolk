// Bump (bump handoff): two people tap Bump on Meet and fist-bump their phones. Each phone feels
// the jolt with its own accelerometer, thumps at once, and asks the server (api.bumpConnect),
// which pairs two bumps that arrive within 1.5 seconds. Two phones that moved together are not yet
// two people who meant it: both show the same picture and number, and both press "Same picture".
//
// This file: the copy, the guarded sensor import and the detector. The steps are bumpMachine.ts,
// useBump.ts joins them to the phone; BumpButton.tsx, BumpImpact.tsx and popups/BumpSignPopup.tsx draw them.
import { Platform } from 'react-native';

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
 * Development only: Bump without a sensor or a threshold, and a long press on the armed button is
 * the jolt. On a simulator with EXPO_PUBLIC_BUMP_SIM=1; in a browser for a page that sets
 * `meshfolk-dev:bump` in localStorage (tests/e2e/meeting.mjs). `__DEV__` is a build-time constant,
 * so a production bundle holds false here and nothing else.
 */
export const BUMP_SIM: boolean =
  __DEV__ &&
  (process.env.EXPO_PUBLIC_BUMP_SIM === '1' ||
    (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage?.getItem('meshfolk-dev:bump') === '1'));

export async function bumpAvailable(): Promise<boolean> {
  if (!BUMP_ENABLED) return false;
  if (__DEV__ && BUMP_SIM) return true;
  if (Platform.OS === 'web') return false;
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

export const bumpCopy = {
  /** The button at rest. */
  pill: 'Bump',
  pillLabel: 'Bump phones to connect',
  /** Armed. */
  armed: 'Bump now',
  armedCaption: 'Hold your phone and fist-bump theirs.',
  /** The jolt was felt. */
  finding: 'Looking for their phone.',
  /** Both phones show one picture and one number. */
  sign: {
    title: 'Same on both phones?',
    same: 'Same picture',
    different: 'Different',
    /** Under the picture, until I answer. */
    compare: 'Hold your phones side by side.',
    /** After "Same picture", until the other person presses it too. */
    agreed: 'Waiting for them to press it too.',
    /** Said by a screen reader: "a teapot, and the number 47". */
    spoken: (picture: string, number: number) => `${picture}, and the number ${number}`,
  },
  /** Nobody was found, or one of us said "Different". */
  miss: 'No match this time. Try again, or scan.',
  /** The same end, while more than two phones were bumped at that moment: another try is no better. */
  unclear: 'Several phones at once. Scan their code.',
  /** The picture was up for 30 seconds without two yeses. */
  late: 'That took too long. Try again, or scan.',
  /** bumpConnect() answered rate_limited. */
  limited: 'Too many bumps. Scan their code for now.',
} as const;
