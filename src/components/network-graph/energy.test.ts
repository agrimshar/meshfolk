import { expect, it } from 'vitest';

import { energyAt } from './energy';

it('wakes softly, moves for a few seconds, and is at rest after five', () => {
  expect(energyAt(0)).toBe(0);
  expect(energyAt(400)).toBe(1);
  expect(energyAt(3900)).toBe(1);
  expect(energyAt(4500)).toBeCloseTo(0.5, 5);
  expect(energyAt(5000)).toBe(0);
  expect(energyAt(60000)).toBe(0);
  // It never jumps: nothing on the map starts or stops at once.
  for (let t = 0; t < 6000; t += 32) expect(Math.abs(energyAt(t + 32) - energyAt(t))).toBeLessThan(0.09);
});
