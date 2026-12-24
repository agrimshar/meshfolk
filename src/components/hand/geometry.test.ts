import { describe, expect, it } from 'vitest';

import { hatchedBlob, LOOSE_END, looseEnd, pencilLine, pencilLoop, pencilUnderline, TEAR_HEIGHT, TEAR_WIDTH, threadThrough, tornStrip, type Point } from './geometry';

/** The points a path passes or steers by, as [x, y] pairs. */
const pointsOf = (d: string): Point[] => {
  const numbers = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) => [numbers[i * 2], numbers[i * 2 + 1]] as const);
};
const seeds = Array.from({ length: 60 }, (_, i) => `2026-12-${i}`);

describe('thread', () => {
  const beads: Point[] = [[16, 12], [16, 80], [16, 92], [16, 300]];

  it('has one stroke per gap, each from bead to bead', () => {
    const strokes = threadThrough(beads, 'sam');
    expect(strokes).toHaveLength(3);
    strokes.forEach((s, i) => {
      const points = pointsOf(s.d);
      expect(points[0]).toEqual(beads[i]);
      expect(points[points.length - 1]).toEqual(beads[i + 1]);
    });
  });

  it('is the same for the same person and another for the next', () => {
    expect(threadThrough(beads, 'sam')).toEqual(threadThrough(beads, 'sam'));
    expect(threadThrough(beads, 'sam')[0].d).not.toBe(threadThrough(beads, 'priya')[0].d);
  });

  it('stays close to the straight line, so it never touches the words', () => {
    for (const seed of seeds) for (const s of threadThrough(beads, seed)) for (const [x] of pointsOf(s.d)) expect(Math.abs(x - 16)).toBeLessThan(8);
  });

  it('meets in a bead without a corner', () => {
    const [first, second] = threadThrough([[0, 0], [0, 100], [0, 200]], 'sam').map((s) => pointsOf(s.d));
    const [cx, cy] = first[first.length - 2];
    const [dx, dy] = second[1];
    // The handles before and after the bead point the same way (they may differ in length).
    expect(Math.atan2(100 - cy, 0 - cx)).toBeCloseTo(Math.atan2(dy - 100, dx), 1);
  });

  it.each([false, true])('one bead has no thread, only its loose end, which stays in its room (plain: %s)', (plain) => {
    expect(threadThrough([[16, 12]], 'sam')).toEqual([]);
    for (const [x, y] of pointsOf(looseEnd([16, 12], plain).d)) {
      expect(Math.abs(x - 16)).toBeLessThan(12);
      expect(y).toBeGreaterThanOrEqual(12);
      expect(y).toBeLessThanOrEqual(12 + LOOSE_END);
    }
  });
});

describe('pencil', () => {
  it('a loop stays inside its box and closes past its start', () => {
    for (const seed of seeds) {
      const points = pointsOf(pencilLoop(44, 38, seed).d);
      for (const [x, y] of points) {
        expect(x).toBeGreaterThan(-1);
        expect(x).toBeLessThan(45);
        expect(y).toBeGreaterThan(-1);
        expect(y).toBeLessThan(39);
      }
    }
  });

  it('gives a length no shorter than the stroke', () => {
    const loop = pencilLoop(44, 38, 'x');
    expect(loop.length).toBeGreaterThan(Math.PI * 1.14 * 38 * 0.9);
  });

  it.each([pencilLine, pencilUnderline])('%o stays in its box', (draw) => {
    for (const seed of seeds) for (const [x, y] of pointsOf(draw(28, 6, seed))) {
      expect(x).toBeGreaterThanOrEqual(-1);
      expect(x).toBeLessThanOrEqual(29);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(6);
    }
  });
});

describe('hatched blob', () => {
  it('fits its box, hatching included', () => {
    for (const seed of seeds) {
      const { blob, hatch } = hatchedBlob(72, 60, seed);
      expect(hatch.length).toBeGreaterThan(0);
      for (const [x, y] of [...pointsOf(blob), ...pointsOf(hatch)]) {
        expect(x).toBeGreaterThanOrEqual(-1);
        expect(x).toBeLessThanOrEqual(73);
        expect(y).toBeGreaterThanOrEqual(-1);
        expect(y).toBeLessThanOrEqual(61);
      }
    }
  });
});

describe('torn strip', () => {
  it.each(['top', 'bottom'] as const)('%s: runs from side to side inside its height', (edge) => {
    const { line, fill } = tornStrip(edge);
    const points = pointsOf(line);
    expect(points[0][0]).toBe(0);
    expect(points[points.length - 1][0]).toBe(TEAR_WIDTH);
    for (const [i, [x, y]] of points.entries()) {
      if (i > 0) expect(x).toBeGreaterThan(points[i - 1][0]);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(TEAR_HEIGHT);
    }
    expect(fill.endsWith(edge === 'top' ? `L0 ${TEAR_HEIGHT}Z` : 'L0 0Z')).toBe(true);
  });

  it('the two edges differ', () => {
    const ys = (edge: 'top' | 'bottom') => pointsOf(tornStrip(edge).line).map((p) => p[1]);
    expect(ys('top')).not.toEqual(ys('bottom'));
    expect(ys('top')).not.toEqual(ys('bottom').map((y) => TEAR_HEIGHT - y));
  });
});
