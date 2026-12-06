import { describe, expect, it } from 'vitest';

import { OUTCOME_GAP_MS, OUTCOME_WINDOW_MS, outcomeDelay } from './hapticTiming';

describe('outcomeDelay', () => {
  it('an answer after the gap plays at once', () => {
    expect(outcomeDelay(1000, 1000 + OUTCOME_GAP_MS)).toBe(0);
  });
  it('a fast answer waits out the rest of the gap after the press haptic', () => {
    expect(outcomeDelay(1000, 1040)).toBe(OUTCOME_GAP_MS - 40);
  });
  it('still plays at the end of the window', () => {
    expect(outcomeDelay(0, OUTCOME_WINDOW_MS)).toBe(0);
  });
  it('plays nothing after the window (sent later from the offline queue)', () => {
    expect(outcomeDelay(0, OUTCOME_WINDOW_MS + 1)).toBeNull();
  });
  it('a clock that went back counts as no time', () => {
    expect(outcomeDelay(1000, 900)).toBe(OUTCOME_GAP_MS);
  });
});
