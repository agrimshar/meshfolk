import { describe, expect, it } from 'vitest';

import { bottomLift } from './bottomLift';

describe('what stands at the bottom edge', () => {
  it('stays as drawn over a home indicator or the line of Android gestures', () => {
    for (const inset of [0, 16, 21, 24, 34]) expect(bottomLift(inset, 34)).toBe(0);
  });

  it('clears the three buttons of Android', () => {
    for (const drawn of [24, 28, 40]) expect(drawn + bottomLift(48, 34)).toBeGreaterThanOrEqual(48 + 8);
  });
});
