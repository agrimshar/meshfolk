// The app's drawing hand, as pure functions: the thread of the Network bloom, a pencil loop
// round a word, the hatched blob behind every monster, the torn edge of the profile band.
// Nothing here is random: the same `seed` always draws the same line. No React Native, so
// geometry.test.ts runs it in Node.
import { closedCurve, hash01, openCurve } from '../network-graph/geometry';
import { BAND_PATH, BAND_TOP, BAND_WIDTH } from '../paperBandArt';

export type Point = readonly [x: number, y: number];

/** A line to draw: its path, and a length never shorter than the real one (for a dash that draws it). */
export type Stroke = { d: string; length: number };

/** A value from -1 to 1 for this seed. */
const sway = (seed: string, salt: string) => hash01(seed, salt) * 2 - 1;

/** Length of an open curve through flat points, 8% over: the curve swings wider than its points. */
function strokeLength(pts: readonly number[]): number {
  let sum = 0;
  for (let i = 2; i < pts.length; i += 2) sum += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return Math.ceil(sum * 1.08);
}

/** One wave of the thread is about this long, and swings this far from the straight line. */
const WAVE = 34;
const SWING = 4;

/** The points between two beads: a loose line that swings to one side, then the other. */
function wander([ax, ay]: Point, [bx, by]: Point, seed: string): number[] {
  const length = Math.hypot(bx - ax, by - ay);
  if (length < WAVE / 2) return [];
  const count = Math.max(2, Math.round(length / WAVE));
  const [nx, ny] = [-(by - ay) / length, (bx - ax) / length];
  let side = hash01(seed, 'side') < 0.5 ? -1 : 1;
  const out: number[] = [];
  for (let i = 1; i <= count; i++) {
    const t = (i + 0.18 * sway(seed, `t${i}`)) / (count + 1);
    const swing = side * SWING * (0.55 + 0.45 * hash01(seed, `swing${i}`));
    out.push(ax + (bx - ax) * t + nx * swing, ay + (by - ay) * t + ny * swing);
    side = -side;
  }
  return out;
}

/**
 * The thread through a row of beads: one stroke for each gap, so a gap can be dotted or
 * drawn by itself. The strokes meet in the beads without a corner.
 */
export function threadThrough(beads: readonly Point[], seed: string): Stroke[] {
  const gaps = beads.slice(1).map((bead, i) => [...beads[i], ...wander(beads[i], bead, `${seed}${i}`), ...bead]);
  return gaps.map((pts, i) => {
    const before = gaps[i - 1];
    const after = gaps[i + 1];
    return {
      d: openCurve(pts, before?.[before.length - 4], before?.[before.length - 3], after?.[2], after?.[3]),
      length: strokeLength(pts),
    };
  });
}

/** How far below its last bead the loose end of a thread reaches. */
export const LOOSE_END = 40;

/**
 * The loose end under the last bead: down, one small loop, and off. The story goes on.
 * `plain`: without the loop, for a dotted thread (its dots would read as a smudge) and under a face
 * (which would cover half of it).
 */
export function looseEnd([x, y]: Point, plain = false): Stroke {
  const line = plain ? [0, 0, -3, 10, 2, 20, 3, 29, -1, LOOSE_END - 1] : [0, 0, -3, 9, -1, 18, 5, 24, 10, 21, 8, 15, 2, 17, -2, 25, -1, 33, 3, LOOSE_END - 1];
  const pts = line.map((v, i) => v + (i % 2 ? y : x));
  return { d: openCurve(pts), length: strokeLength(pts) };
}

/**
 * A pencil loop round something `width` by `height`, as a day is circled on a wall calendar.
 * It starts at the upper left, a little inside, and runs on past its own start. Every
 * point stays inside the box, so a 2px stroke needs a box 2px larger.
 */
export function pencilLoop(width: number, height: number, seed: string): Stroke {
  const start = -Math.PI * (0.66 + 0.1 * hash01(seed, 'start'));
  const steps = 13;
  const pts: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = start + Math.PI * 2 * 1.14 * t;
    const reach = 0.88 + 0.08 * t + 0.03 * sway(seed, `r${i}`);
    pts.push(width / 2 + (width / 2) * reach * Math.cos(angle), height / 2 + (height / 2) * reach * Math.sin(angle));
  }
  return { d: openCurve(pts), length: strokeLength(pts) };
}

/** A short pencil stroke, `width` long, on the middle of a box `height` tall. */
export function pencilLine(width: number, height: number, seed: string): string {
  const y = (i: number) => height / 2 + (height / 2 - 1) * 0.8 * sway(seed, `y${i}`);
  return openCurve([1, y(0), width * 0.3, y(1), width * 0.62, y(2), width - 1, y(3)]);
}

/** An underline drawn there and halfway back without lifting the pencil. Stays in the box. */
export function pencilUnderline(width: number, height: number, seed: string): string {
  const x = (at: number, i: number) => 1 + (width - 2) * at + 2 * sway(seed, `x${i}`) * (at > 0 && at < 1 ? 1 : 0);
  const y = (at: number, i: number) => height * (at + 0.08 * sway(seed, `y${i}`));
  return openCurve([x(0, 0), y(0.42, 0), x(0.35, 1), y(0.24, 1), x(0.72, 2), y(0.26, 2), x(1, 3), y(0.2, 3), x(0.66, 4), y(0.58, 4), x(0.42, 5), y(0.8, 5)]);
}

/** Every hatch in the monster scenes and the profile band rises this much per unit to the right. */
const HATCH_SLOPE = 0.68;
const HATCH_STEP = 5;

/**
 * What stands behind every monster: a soft blob, and pencil hatching that slips off it to the
 * upper right. Both fit in `width` by `height`.
 */
export function hatchedBlob(width: number, height: number, seed: string): { blob: string; hatch: string } {
  const [bx, by, brx, bry] = [width * 0.46, height * 0.54, width * 0.45, height * 0.45];
  const blob: number[] = [];
  for (let i = 0; i < 9; i++) {
    const angle = ((i + 0.25 * sway(seed, `a${i}`)) / 9) * Math.PI * 2;
    const reach = 0.92 + 0.07 * sway(seed, `b${i}`);
    blob.push(bx + brx * reach * Math.cos(angle), by + bry * reach * Math.sin(angle));
  }
  // The hatching fills an ellipse of its own. Each line is the chord where it crosses it.
  const [cx, cy, rx, ry] = [width * 0.6, height * 0.42, width * 0.38, height * 0.4];
  const lines: string[] = [];
  const spread = Math.hypot(ry, HATCH_SLOPE * rx);
  for (let c = -spread + HATCH_STEP; c < spread; c += HATCH_STEP) {
    // (x / rx)^2 + ((c - slope * x) / ry)^2 = 1, x and c measured from the ellipse's centre.
    const a = 1 / rx ** 2 + HATCH_SLOPE ** 2 / ry ** 2;
    const b = (-2 * c * HATCH_SLOPE) / ry ** 2;
    const root = Math.sqrt(Math.max(0, b ** 2 - 4 * a * (c ** 2 / ry ** 2 - 1)));
    const end = (sign: 1 | -1) => {
      const x = ((-b + sign * root) / (2 * a)) * (0.93 + 0.07 * sway(seed, `h${c}${sign}`));
      return `${(cx + x).toFixed(1)} ${(cy + c - HATCH_SLOPE * x).toFixed(1)}`;
    };
    if (root > 0) lines.push(`M${end(-1)}L${end(1)}`);
  }
  return { blob: closedCurve(blob), hatch: lines.join('') };
}

/** The torn edge is drawn this wide and stretched to the screen, as the profile band is. */
export const TEAR_WIDTH = BAND_WIDTH;

/** The band's own torn edge, left to right, its highest point at 0. */
const tear: readonly Point[] = (() => {
  const numbers = (BAND_PATH.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  // "M0 -400 H390 V181.9 L380.2 186.8 ... L0 164.9 V-400": after the first three numbers (0,
  // -400, 390) comes the y at 390, then x y pairs, then the way back up.
  const [, , width, first, ...rest] = numbers;
  const points: Point[] = [[width, first]];
  for (let i = 0; i + 1 < rest.length; i += 2) if (rest[i + 1] !== BAND_TOP) points.push([rest[i], rest[i + 1]]);
  const top = Math.min(...points.map((p) => p[1]));
  return points.reverse().map(([x, y]) => [x, y - top] as const);
})();

/** Height of the torn strip. */
export const TEAR_HEIGHT = Math.ceil(Math.max(...tear.map((p) => p[1])));

/**
 * A torn strip `TEAR_WIDTH` by `TEAR_HEIGHT`: `fill` is the paper, `line` its edge. `top`: the
 * paper is below the edge (the strip opens a sheet); `bottom`: above it. The two are not
 * mirror images, and neither is the band's edge as it stands, so a screen never repeats one.
 */
export function tornStrip(edge: 'top' | 'bottom'): { fill: string; line: string } {
  const points = edge === 'top' ? tear.map(([x, y]) => [x, TEAR_HEIGHT - y] as const) : tear.map(([x, y]) => [TEAR_WIDTH - x, y] as const).reverse();
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const paper = edge === 'top' ? TEAR_HEIGHT : 0;
  return { fill: `${line}L${TEAR_WIDTH} ${paper}L0 ${paper}Z`, line };
}
