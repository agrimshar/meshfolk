import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AWAKE_MS, CALM_MS, energyAt, RISE_MS } from './energy';

/** One step: about 30 a second. A long wait between two frames counts as this much at most. */
const STEP_MS = 32;
const MAX_STEP_MS = 64;

/** `seconds`: how long it has moved in all. `energy`: how alive it is now, 0 to 1. */
export type IdleClock = { seconds: SharedValue<number>; energy: SharedValue<number> };

/**
 * The one clock of everything on the map that moves by itself: the sway, the soft shapes, the ring
 * round You. It runs on the UI thread for a few seconds, slows down and stands still, wherever things
 * are; after that nothing on the map costs a frame. `wake` starts it again: a touch, a new person.
 * It wakes by itself when `moves` turns true (the map comes to the front).
 */
export function useIdle(moves: boolean): IdleClock & { wake: () => void } {
  const seconds = useSharedValue(0);
  const energy = useSharedValue(0);
  const since = useSharedValue(0);
  const last = useSharedValue(-1);
  const woken = useSharedValue(false);
  const wokenAt = useRef(0);
  const stop = useRef(() => {});

  const calm = useCallback(() => {
    // Touched while this was on its way: the next frame starts anew.
    if (Date.now() - wokenAt.current > CALM_MS) stop.current();
  }, []);
  const frame = useFrameCallback(({ timestamp }) => {
    'worklet';
    const before = last.get();
    if (before >= 0 && timestamp - before < STEP_MS) return;
    last.set(timestamp);
    if (woken.get()) {
      woken.set(false);
      since.set(energy.get() * RISE_MS);
    }
    if (before < 0) return;
    const step = Math.min(timestamp - before, MAX_STEP_MS);
    since.set(since.get() + step);
    const now = energyAt(since.get());
    energy.set(now);
    seconds.set(seconds.get() + (step / 1000) * now);
    if (since.get() >= AWAKE_MS + CALM_MS) scheduleOnRN(calm);
  }, false);

  const wake = useCallback(() => {
    if (!moves) return;
    wokenAt.current = Date.now();
    woken.set(true);
    frame.setActive(true);
  }, [moves, woken, frame]);

  useEffect(() => {
    stop.current = () => {
      frame.setActive(false);
      last.set(-1);
    };
    if (moves) wake();
    else energy.set(0);
    return () => stop.current();
  }, [moves, wake, frame, last, energy]);

  return useMemo(() => ({ seconds, energy, wake }), [seconds, energy, wake]);
}
