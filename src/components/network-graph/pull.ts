// A pulled petal: its displacement and how it goes home. Shared by the drag gesture in
// NetworkGraph and the development pull driver (dev.ts), so both run the same spring.
import { ReduceMotion, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { durations, easings, springs } from '@/theme/motion';

import { PULL_LIMIT, softLimitInverse, softLimitSlope } from './geometry';

export type Pull = { x: SharedValue<number>; y: SharedValue<number> };

/**
 * Sends a pulled petal home. With motion: theme.motion.springs.petal (stiffness 60,
 * damping 5: it overshoots and wobbles), carrying the finger's speed through the soft
 * limit. With Reduce Motion: a short ease, no wobble.
 */
export function releasePull(pull: Pull, vx: number, vy: number, reduceMotion: boolean): void {
  'worklet';
  if (reduceMotion) {
    const back = { duration: durations.reduced, easing: easings.standard, reduceMotion: ReduceMotion.Never };
    pull.x.set(withTiming(0, back));
    pull.y.set(withTiming(0, back));
    return;
  }
  const [rx, ry] = softLimitInverse(pull.x.get(), pull.y.get(), PULL_LIMIT);
  const slope = softLimitSlope(Math.sqrt(rx * rx + ry * ry), PULL_LIMIT);
  pull.x.set(withSpring(0, { ...springs.petal, velocity: vx * slope }));
  pull.y.set(withSpring(0, { ...springs.petal, velocity: vy * slope }));
}
