import { describe, expect, it } from 'vitest';

import { hatchedBlob, LOOSE_END, looseEnd, pencilLine, pencilLoop, pencilUnderline, threadThrough, tie, type Point } from './geometry';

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

describe('tie', () => {
  const ACROSS = 184;

  it('one thread from each side, both to one crossing, where the loop starts and ends', () => {
    for (const seed of seeds) {
      const { left, right, loop } = tie(ACROSS, seed);
      const [l, r, o] = [left, right, loop].map((s) => pointsOf(s.d));
      expect(l[0]).toEqual([0, 0]);
      expect(r[0]).toEqual([ACROSS, 0]);
      expect(r.at(-1)).toEqual(l.at(-1));
      expect(o[0]).toEqual(l.at(-1));
      expect(o.at(-1)).toEqual(l.at(-1));
    }
  });

  it('is one knot for one pair, and another for the next', () => {
    expect(tie(ACROSS, 'ab')).toEqual(tie(ACROSS, 'ab'));
    expect(tie(ACROSS, 'ab').loop.d).not.toBe(tie(ACROSS, 'ac').loop.d);
  });

  it('stays between two faces of 96 and in the room TieScene gives it', () => {
    for (const seed of seeds) {
      const { left, right, loop, ticks } = tie(ACROSS, seed);
      for (const [x, y] of [...ticks, loop].flatMap((s) => pointsOf(s.d))) {
        expect(x).toBeGreaterThan(48);
        expect(x).toBeLessThan(ACROSS - 48);
        expect(y).toBeGreaterThan(-59);
      }
      for (const [, y] of [left, right, loop].flatMap((s) => pointsOf(s.d))) expect(y).toBeLessThan(23);
    }
  });

  it('runs through the crossing without a corner', () => {
    const { left, loop } = tie(ACROSS, 'ab');
    const [a, b] = [pointsOf(left.d), pointsOf(loop.d)];
    const [[ax, ay], [x, y]] = a.slice(-2);
    expect(Math.atan2(y - ay, x - ax)).toBeCloseTo(Math.atan2(b[1][1] - y, b[1][0] - x), 1);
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
