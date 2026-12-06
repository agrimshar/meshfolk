// Development only: drive a pull without a finger, for simulators and recordings where no
// touch can be injected. It moves the same pull values the drag gesture moves and sends
// the petal home with the same release (pull.ts), so the drawing, the soft limit and the
// spring are what a finger gets. It does not exercise the gesture recogniser itself.
import { withTiming } from 'react-native-reanimated';

import { PULL_LIMIT, softLimit, type PetalSpec } from './geometry';
import { releasePull, type Pull } from './pull';

type Target = { pulls: Pull[]; petals: readonly PetalSpec[]; reduceMotion: boolean };

const targets: Target[] = [];

/** NetworkGraph calls this in development builds; returns the unregister function. */
export function registerDevTarget(target: Target): () => void {
  targets.push(target);
  return () => {
    const i = targets.indexOf(target);
    if (i >= 0) targets.splice(i, 1);
  };
}

/**
 * Pulls petal `index` of the most recently mounted bloom: `along` px outward and
 * `across` px sideways (finger distance, before the soft limit), over `moveMs`, holds for
 * `holdMs`, then lets go. Returns false when there is no such petal.
 */
export function devPullPetal(index: number, along = 90, across = 30, moveMs = 450, holdMs = 1200): boolean {
  if (!__DEV__) return false;
  const target = targets[targets.length - 1];
  const petal = target?.petals[index];
  if (!target || !petal) return false;
  const pull = target.pulls[index];
  const c = Math.cos(petal.angle);
  const s = Math.sin(petal.angle);
  const [x, y] = softLimit(c * along - s * across, s * along + c * across, PULL_LIMIT);
  pull.x.set(withTiming(x, { duration: moveMs }));
  pull.y.set(withTiming(y, { duration: moveMs }));
  setTimeout(() => releasePull(pull, 0, 0, target.reduceMotion), moveMs + holdMs);
  return true;
}
