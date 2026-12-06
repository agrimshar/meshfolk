// When an outcome haptic (success, warning) still belongs to the press that caused it.
// Pure: hapticTiming.test.ts runs it in Node. Used by hapticOutcome() in haptics.ts.

/**
 * A server answer later than this after the press plays nothing. It would buzz out of
 * nowhere (a vouch sent later from the offline queue).
 */
export const OUTCOME_WINDOW_MS = 5000;

/** The press haptic (light) and the outcome stay this far apart, so they feel like two taps. */
export const OUTCOME_GAP_MS = 150;

/** How long to wait before the outcome haptic, or null for none. */
export function outcomeDelay(pressedAt: number, now: number): number | null {
  const since = Math.max(0, now - pressedAt);
  if (since > OUTCOME_WINDOW_MS) return null;
  return Math.max(0, OUTCOME_GAP_MS - since);
}
