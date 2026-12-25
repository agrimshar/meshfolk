// How long the map moves by itself, and how it comes to rest (idle.ts). Pure, and a worklet.

/** It moves this long after the last touch, then eases to a stop. */
export const AWAKE_MS = 4000;
export const CALM_MS = 1000;
/** It starts again this softly. */
export const RISE_MS = 400;

/** How alive the map is, `since` ms after it woke: 0 at rest, 1 in full motion. */
export function energyAt(since: number): number {
  'worklet';
  if (since < RISE_MS) return Math.max(0, since / RISE_MS);
  const x = Math.min(1, Math.max(0, (since - AWAKE_MS) / CALM_MS));
  return 1 - x * x * (3 - 2 * x);
}
