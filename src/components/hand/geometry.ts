// The app's drawing hand, as pure functions: the thread of the Network bloom, a pencil loop
// round a word, the hatched blob behind every monster.
// Nothing here is random: the same `seed` always draws the same line. No React Native, so
// geometry.test.ts runs it in Node.
import { closedCurve, hash01, openCurve } from '../network-graph/geometry';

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

/** The two threads of a tie, the loop that closes its knot, and the three ink ticks over it. */
export type Tie = { left: Stroke; right: Stroke; loop: Stroke; ticks: Stroke[] };

/** The loop of a tie from its crossing back to it: up on the right, over the top, down on the left. Of its width and height. */
const LOOP: readonly Point[] = [[0, 0], [0.78, 0.3], [1, 0.58], [0.64, 0.88], [0, 1], [-0.64, 0.88], [-1, 0.58], [-0.78, 0.3], [0, 0]];

/**
 * Two people tied: one thread leaves (0, 0) and one leaves (`across`, 0). They meet halfway, where
 * the line runs on into one loop and out again: the knot of the introduction icon, drawn large. It
 * hangs a little under the straight line, as a thread does, and stands over its crossing. The strokes
 * join without a corner. The same seed ties the same knot.
 */
export function tie(across: number, seed: string): Tie {
  const [cx, cy] = [across / 2 + 3 * sway(seed, 'x'), 7 + 2 * sway(seed, 'y')];
  const wide = 17 * (1 + 0.1 * sway(seed, 'wide'));
  const high = 40 * (1 + 0.06 * sway(seed, 'high'));
  const lean = 4 * sway(seed, 'lean');
  const loop = LOOP.flatMap(([x, y]) => [cx + x * wide + y * lean, cy - y * high]);
  const side = (from: number, dir: 1 | -1) => {
    const dip = 6 + 4 * hash01(seed, `dip${dir}`);
    return [from, 0, from + dir * across * 0.24, dip, cx - dir * wide * 1.15, cy + 6 + 1.5 * sway(seed, `low${dir}`), cx, cy];
  };
  const [left, right] = [side(0, 1), side(across, -1)];
  const [topX, topY] = [cx + lean, cy - high];
  const tick = (i: -1 | 0 | 1): Stroke => {
    const angle = 0.72 * i + 0.09 * sway(seed, `tick${i}`);
    const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
    // Measured from the middle of the loop's round head.
    const [from, to] = [wide + 8, wide + 17 + 2.5 * sway(seed, `long${i}`)];
    const y = topY + wide;
    return { d: openCurve([topX + from * dx, y + from * dy, topX + to * dx, y + to * dy]), length: Math.ceil(to - from) + 1 };
  };
  return {
    left: { d: openCurve(left, undefined, undefined, loop[2], loop[3]), length: strokeLength(left) },
    right: { d: openCurve(right, undefined, undefined, loop[14], loop[15]), length: strokeLength(right) },
    loop: { d: openCurve(loop, left[4], left[5], right[4], right[5]), length: strokeLength(loop) },
    ticks: [tick(-1), tick(0), tick(1)],
  };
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
