import { describe, expect, it } from 'vitest';

import { CONFETTI_COLORS, confettiAt, confettiPieces } from './confettiPieces';

/** mulberry32: the same pieces on every run. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('confetti (F12)', () => {
  const pieces = confettiPieces(40, seeded(7));
  it('makes 40 pieces in all six colours, rectangles and dots', () => {
    expect(pieces).toHaveLength(40);
    for (const c of CONFETTI_COLORS) expect(pieces.filter((p) => p.color === c).length).toBeGreaterThanOrEqual(6);
    expect(pieces.some((p) => p.width !== p.height)).toBe(true);
    expect(pieces.some((p) => p.width === p.height)).toBe(true);
  });
  it('bursts upward', () => {
    for (const p of pieces) expect(p.vy).toBeLessThan(0);
  });
  it('starts at the centre, falls below it, and is gone after 1.6 s', () => {
    for (const p of pieces) {
      const start = confettiAt(p, 0, 1.6);
      expect(start.x).toBeCloseTo(0);
      expect(start.y).toBeCloseTo(0);
      expect(start.opacity).toBe(1);
      expect(confettiAt(p, -0.01, 1.6).opacity).toBe(0);
      expect(confettiAt(p, 1.6, 1.6).opacity).toBe(0);
      expect(confettiAt(p, 1.59, 1.6).y).toBeGreaterThan(0);
      expect(Math.abs(confettiAt(p, 1.59, 1.6).x)).toBeLessThan(210);
    }
  });
  it('never rises more than about 70px', () => {
    for (const p of pieces) {
      for (let t = 0; t <= 1.6; t += 0.02) expect(confettiAt(p, t, 1.6).y).toBeGreaterThan(-70);
    }
  });
});
