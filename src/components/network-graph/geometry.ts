// Geometry of the Network bloom (NetworkGraph). Pure functions with no React Native
// imports: they run in unit tests, on the JS thread (layout, once per set of people and
// screen size) and on the UI thread (the 'worklet' functions, every frame).
//
// Every shape comes from the reference drawing in mf/meshfolk-design-export/screens/html/
// Network.html and NetworkMany.html (390 by 844, You at 195,420). Measured there:
// - A petal is a closed Catmull-Rom curve through 8 anchors. In the petal's own frame
//   (u along the line from You to the face, v across it, both in units of the petal's
//   length) the anchors sit at PETAL_U / PETAL_V, each petal a little lopsided.
// - Contours are copies of the edge scaled about a pinch point at u 0.2, v ±0.12, on
//   alternating sides: 3 contours at 0.38, 0.62, 0.82 with few petals, 2 at 0.46, 0.75
//   with 8 (the line budget).
// - The thread runs in from off-screen bottom left, through You, makes a loop of three
//   points inside every petal, comes back through You and leaves off the top right.
// - The ribbon is 12 or 24 hairlines spaced evenly between two boundary curves, pinched
//   behind You.
// - The three soft shapes are closed curves through 7 points.

import { helpLine } from './sizes';

export const TAU = Math.PI * 2;

/** The frames are drawn at 390 by 844 with You at (195, 420). */
export const FRAME = { width: 390, height: 844, cx: 195, cy: 420 } as const;

/** People who get a petal; everyone after them is the ribbon (README "Many people"). */
export const MAX_PETALS = 8;
/** A pulled face follows the finger up to this far (README "Pull": soft limit at 110px). */
export const PULL_LIMIT = 110;
/** A touch that moves less than this is a tap; more is a pull (fixes handoff F9: under 10px is a tap). */
export const TAP_SLOP = 10;
/** Ribbon: 12 hairlines with 8 people or fewer, 24 with more, never more than 300. */
export const RIBBON_FEW = 12;
export const RIBBON_MANY = 24;
export const RIBBON_CAP = 300;

/** Idle motion (README "Idle"): a few degrees of sway, a little breathing, a faint shimmer. */
export const MOTION = {
  /** Sway amplitude in radians (2 degrees). */
  sway: (2 * Math.PI) / 180,
  /** Breathing: the petal length grows and shrinks by this fraction. */
  breath: 0.025,
  /** Contour shimmer: each contour point moves this fraction of its distance from the pinch point. */
  shimmer: 0.012,
  /** One shimmer cycle, in seconds. */
  shimmerPeriod: 2.8,
  /** Soft shapes: scale wobble and turn (radians) of the slow morph. */
  morphScale: 0.05,
  morphTurn: (3 * Math.PI) / 180,
} as const;

// Petal template: anchor positions in the petal's frame, averaged over the 12 petals of
// the two frames. v is negative on one side of the axis and positive on the other.
const PETAL_U = [0.08, 0.14, 0.4, 0.8, 1, 0.88, 0.52, 0.2];
const PETAL_V = [0.02, -0.17, -0.29, -0.26, -0.025, 0.21, 0.31, 0.18];
/** Anchors whose width varies per person (not the base or the tip). */
const PETAL_JITTERED = [false, true, true, true, false, true, true, true];
/** Petals are wider with few people (Network.html) than with 8 (NetworkMany.html). */
const WIDTH_FEW = 1.12;
const WIDTH_MANY = 0.94;
const PINCH_U = 0.2;
const PINCH_V = 0.12;
const CONTOURS_FEW = [0.38, 0.62, 0.82];
const CONTOURS_MANY = [0.46, 0.75];
/** More petals than this draw 2 contours each instead of 3. */
const FEW_CONTOURS_UP_TO = 5;
/** The thread's loop inside a petal (Network.html: Sam, Dev, Noor, Kai). */
const LOOP_U = [0.34, 0.78, 0.5];
const LOOP_V = [-0.28, 0.14, 0.38];

// Thread lead-in and lead-out, in frame coordinates. Points far from You scale with the
// screen (so they stay off-screen); the one next to You scales with the bloom.
type FramePoint = readonly [x: number, y: number, withBloom: 0 | 1];
const THREAD_IN: readonly FramePoint[] = [
  [-30, 800, 0],
  [96, 750, 0],
  [44, 630, 0],
  [155, 490, 1],
];
const THREAD_OUT: readonly FramePoint[] = [
  [265, 330, 1],
  [360, 280, 0],
  [310, 150, 0],
  [420, -20, 0],
];

// Ribbon boundaries: the first and last hairline of each frame (5 anchors each).
const RIBBON_EDGES = {
  few: [
    [-60, 880, 49.6, 694.2, 190.2, 406.9, 313.1, 234.1, 434.7, -36.8],
    [24.3, 897.4, 118.6, 714.8, 212.4, 431.5, 360, 296, 458.3, 91],
  ],
  many: [
    [-140, 880, 29.6, 654.2, 175.2, 396.9, 243.1, 174.1, 294.7, -76.8],
    [94.3, 957.4, 208.6, 754.8, 237.4, 451.5, 410, 336, 498.3, 211],
  ],
} as const;

/** The three soft shapes of Network.html, 7 anchors each, in frame coordinates. */
const BLOBS = [
  {
    kind: 'pine',
    pts: [277.2, 460, 253, 510.1, 207.9, 531.9, 177.9, 486.1, 173.7, 431.6, 208.2, 390.4, 253.9, 408.2],
    period: 11,
    phase: 0,
  },
  {
    kind: 'fog',
    pts: [209.2, 390, 193.5, 431.6, 144, 442.2, 97.6, 416.1, 105.1, 367.4, 143.7, 337.6, 194.5, 347],
    period: 13,
    phase: 2.1,
  },
  {
    kind: 'slate',
    pts: [300.6, 560, 286.4, 589.7, 257.7, 595.5, 230.8, 578.3, 229.1, 540.9, 256.6, 519.5, 287.5, 528.5],
    period: 9,
    phase: 4.2,
  },
] as const;

/** Centre of the small soft shape in Network.html, and how far left of Noor's face it sits. */
const SLATE_AT = [264.7, 558] as const;
const SLATE_BESIDE = 45;
/** Its lowest point under its centre, at the widest of its slow morph. */
const SLATE_FOOT = 41;
/** Typical petal length in the frames; each person gets 0.78 to 1.12 of it (the frames run 123 to 188). */
const PETAL_REACH = 165;
/** Bloom scale limits: smaller phones shrink the bloom, the 480 web column grows it a little. */
const MIN_SCALE = 0.72;
const MAX_SCALE = 1.12;
/** Frame band between the search bar (bottom 112) and the All people pill (top 688). */
const FRAME_TOP_CLEAR = 112;
const FRAME_BAND = 688 - FRAME_TOP_CLEAR;
/** Where You sit in that band on the frame: (420 - 112) / 576, a little below the middle. */
const HEART_IN_BAND = (FRAME.cy - FRAME_TOP_CLEAR) / FRAME_BAND;
/** Rounds of pushing clashing faces apart, after the radial moves (separateFaces). */
const SEPARATE_ROUNDS = 200;
/** Free space kept around faces: from the screen sides, from the chrome, between faces. */
const MARGIN_X = 10;
const MARGIN_Y = 12;
const FACE_GAP = 6;
/** Cost of turning the ring, in petal lengths lost per radian of turn. */
const TURN_COST = 0.25;
/** Cost of a face without room, for each px that is missing. */
const NO_ROOM_COST = 20;
/** Petals keep this far from straight up, down, left and right (radians), at this cost. */
const AXIS_CLEAR = (15 * Math.PI) / 180;
const AXIS_COST = 1;

// ---------------------------------------------------------------------------------------
// Types

export type NodeMetrics = {
  /** Avatar diameter (avatarSizes.md: 48). */
  avatar: number;
  /** Ring outside the avatar (.mf-avatar--bloom: 3px surface + 1px outline). */
  halo: number;
  /** Avatar to name pill (.mf-bloom-node gap: 4px). */
  gap: number;
  /** Height of the words under a face: the name (bloomName line height + 1px padding above and below), and the lines under it. */
  nameHeight: number;
  /** Name pill side padding (.mf-bloom-name: 8px). */
  namePadX: number;
  /** Estimated width of one character of a name (bloomName, 13px). Layout only. */
  charWidth: number;
  /** The same for the line under a name, where there is one (bloomLine). Layout only. */
  lineCharWidth?: number;
  /** Lines of what a person can help with, under the name. */
  lines?: 0 | 1 | 2;
  /** Widest name pill; longer names truncate, a longer line under the name wraps. */
  maxNameWidth: number;
  /** You: avatar radius plus its halo (40 + 6). */
  meRadius: number;
};

/** `helps`: what they can help with, under the name (a map of one to three people). */
export type BloomPerson = { id: string; firstName: string; helps?: readonly string[] };

export type BloomInput = {
  width: number;
  height: number;
  /** No face or name may reach above this y (the bottom of the search bar). */
  topClear: number;
  /** ...or below this y (the top of the All people pill). */
  bottomClear: number;
  /** Everyone you met, closest first. The first MAX_PETALS get petals. */
  people: readonly BloomPerson[];
  /** Fewer petals than MAX_PETALS, where they do not all fit (firstThatFits). */
  maxPetals?: number;
  node: NodeMetrics;
};

export type PetalSpec = {
  id: string;
  /** Direction from You to the face, radians (0 = right, y down). */
  angle: number;
  /** Distance from You to the face, at rest. */
  length: number;
  /** Width offsets of the 8 anchors, in units of `length`. */
  v: number[];
  /** Side of the contour pinch point (+1 or -1), alternating around the bloom. */
  side: number;
  /** Side the thread enters the petal (+1 or -1), alternating along the thread. */
  loopSide: number;
  swayRate: number;
  swayPhase: number;
  breathRate: number;
  breathPhase: number;
  shimmerPhase: number;
};

export type BlobSpec = {
  kind: 'pine' | 'fog' | 'slate';
  /** Box of the shape on screen; the path is drawn in the box's own coordinates. */
  left: number;
  top: number;
  width: number;
  height: number;
  d: string;
  rate: number;
  phase: number;
};

export type Box = { left: number; top: number; right: number; bottom: number };

/** What the UI thread needs every frame. Small on purpose: it is copied to the UI runtime. */
export type BloomMotion = {
  cx: number;
  cy: number;
  petals: PetalSpec[];
  /** Petal indexes in the order the thread visits them. */
  loopOrder: number[];
  contourScales: number[];
  /** The static thread's last point before You and first point after You: the live thread starts and ends there. */
  threadPrev: [number, number];
  threadNext: [number, number];
  /** The static thread's points one further out: the live thread's end tangents. */
  threadPrev2: [number, number];
  threadNext2: [number, number];
};

export type BloomLayout = BloomMotion & {
  key: string;
  width: number;
  height: number;
  /** 1 on the 390 by 844 frame. */
  scale: number;
  ribbonLines: number;
  /** All hairlines as one path (they never cross, so one element draws them the same). */
  ribbonPath: string;
  /** Thread from off-screen to You, and from You to off-screen, as one path. */
  threadEndsPath: string;
  blobs: BlobSpec[];
  /** Face and name boxes at rest, in people order (for tests and hit checks). */
  nodeBoxes: Box[];
  /** Lines on screen: edges + contours + hairlines + the thread. */
  lineCount: number;
};

// ---------------------------------------------------------------------------------------
// Hashing: every per-person choice comes from the id, so a person keeps their place.

/** FNV-1a over `salt:id`, mapped to [0, 1). */
export function hash01(id: string, salt: string): number {
  const s = `${salt}:${id}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Final avalanche so neighbouring ids spread out.
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

function wrapAngle(a: number): number {
  let r = a % TAU;
  if (r < 0) r += TAU;
  return r;
}

/** Signed smallest difference b - a, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = wrapAngle(b - a);
  if (d > Math.PI) d -= TAU;
  return d;
}

/**
 * Directions of the petals. Each person has a preferred direction from their id. The
 * petals are spread evenly in the order of those directions, and the whole ring is turned
 * to sit as close as it can to everyone's preference (circular mean of the offsets).
 * So: the same set of people always gives the same picture, whatever the closeness
 * order; a newcomer slots in between two neighbours and the rest shift by less than a
 * slot instead of reshuffling.
 */
export function petalAngles(ids: readonly string[]): number[] {
  const n = ids.length;
  if (n === 0) return [];
  const pref = ids.map((id) => hash01(id, 'angle') * TAU);
  const order = ids
    .map((id, i) => i)
    .sort((a, b) => pref[a] - pref[b] || (ids[a] < ids[b] ? -1 : ids[a] > ids[b] ? 1 : 0));
  const slot = TAU / n;
  let sx = 0;
  let sy = 0;
  order.forEach((idx, k) => {
    const o = pref[idx] - slot * k;
    sx += Math.cos(o);
    sy += Math.sin(o);
  });
  const turn = sx * sx + sy * sy < 1e-12 ? 0 : Math.atan2(sy, sx);
  const out = new Array<number>(n);
  const jitterSpan = Math.min(slot, TAU / 4) * 0.3;
  order.forEach((idx, k) => {
    const jitter = (hash01(ids[idx], 'jitter') - 0.5) * jitterSpan;
    out[idx] = wrapAngle(turn + slot * k + jitter);
  });
  return out;
}

/** 12 hairlines with 8 people or fewer, 24 with more (never more than 300). */
export function ribbonLineCount(total: number): number {
  return Math.min(RIBBON_CAP, total > MAX_PETALS ? RIBBON_MANY : RIBBON_FEW);
}

export function contourScalesFor(petals: number): number[] {
  return petals <= FEW_CONTOURS_UP_TO ? CONTOURS_FEW : CONTOURS_MANY;
}

/** Lines on screen for a number of people (the README's budget: about 50). */
export function lineCountFor(total: number): number {
  const petals = Math.min(MAX_PETALS, Math.max(0, total));
  return petals * (1 + contourScalesFor(petals).length) + ribbonLineCount(total) + 1;
}

// ---------------------------------------------------------------------------------------
// Curves (worklets: also run on the UI thread)

function fmt(v: number): number {
  'worklet';
  return Math.round(v * 10) / 10;
}

/** Closed uniform Catmull-Rom curve through flat points [x0, y0, x1, y1, ...], as SVG. */
export function closedCurve(pts: readonly number[]): string {
  'worklet';
  const n = pts.length / 2;
  if (n < 3) return '';
  let d = 'M' + fmt(pts[0]) + ',' + fmt(pts[1]);
  for (let i = 0; i < n; i++) {
    const a = ((i - 1 + n) % n) * 2;
    const b = i * 2;
    const c = ((i + 1) % n) * 2;
    const e = ((i + 2) % n) * 2;
    d +=
      'C' +
      fmt(pts[b] + (pts[c] - pts[a]) / 6) +
      ',' +
      fmt(pts[b + 1] + (pts[c + 1] - pts[a + 1]) / 6) +
      ' ' +
      fmt(pts[c] - (pts[e] - pts[b]) / 6) +
      ',' +
      fmt(pts[c + 1] - (pts[e + 1] - pts[b + 1]) / 6) +
      ' ' +
      fmt(pts[c]) +
      ',' +
      fmt(pts[c + 1]);
  }
  return d + 'Z';
}

/**
 * Open Catmull-Rom curve through flat points. The end tangents use the given outside
 * neighbours; by default each end is its own neighbour (as the frames draw it).
 */
export function openCurve(
  pts: readonly number[],
  prevX?: number,
  prevY?: number,
  nextX?: number,
  nextY?: number,
): string {
  'worklet';
  const n = pts.length / 2;
  if (n < 2) return '';
  const px = prevX === undefined ? pts[0] : prevX;
  const py = prevY === undefined ? pts[1] : prevY;
  const qx = nextX === undefined ? pts[2 * n - 2] : nextX;
  const qy = nextY === undefined ? pts[2 * n - 1] : nextY;
  let d = 'M' + fmt(pts[0]) + ',' + fmt(pts[1]);
  for (let i = 0; i < n - 1; i++) {
    const b = i * 2;
    const c = b + 2;
    const ax = i === 0 ? px : pts[b - 2];
    const ay = i === 0 ? py : pts[b - 1];
    const ex = i === n - 2 ? qx : pts[c + 2];
    const ey = i === n - 2 ? qy : pts[c + 3];
    d +=
      'C' +
      fmt(pts[b] + (pts[c] - ax) / 6) +
      ',' +
      fmt(pts[b + 1] + (pts[c + 1] - ay) / 6) +
      ' ' +
      fmt(pts[c] - (ex - pts[b]) / 6) +
      ',' +
      fmt(pts[c + 1] - (ey - pts[b + 1]) / 6) +
      ' ' +
      fmt(pts[c]) +
      ',' +
      fmt(pts[c + 1]);
  }
  return d;
}

// ---------------------------------------------------------------------------------------
// Pull (worklets)

/**
 * The soft limit: a pull follows the finger near the face and eases toward `limit`.
 * Returns the displacement to draw for a finger displacement (dx, dy).
 */
export function softLimit(dx: number, dy: number, limit: number): [number, number] {
  'worklet';
  const m = Math.sqrt(dx * dx + dy * dy);
  if (m < 1e-9) return [0, 0];
  const k = (limit * Math.tanh(m / limit)) / m;
  return [dx * k, dy * k];
}

/** Inverse of softLimit, so a petal caught mid-wobble continues from where it is. */
export function softLimitInverse(x: number, y: number, limit: number): [number, number] {
  'worklet';
  const m = Math.sqrt(x * x + y * y);
  if (m < 1e-9) return [0, 0];
  const r = Math.min(m / limit, 0.999);
  const raw = limit * 0.5 * Math.log((1 + r) / (1 - r));
  return [(x * raw) / m, (y * raw) / m];
}

/** How fast the drawn pull moves per unit of finger speed at finger displacement m. */
export function softLimitSlope(m: number, limit: number): number {
  'worklet';
  const t = Math.tanh(m / limit);
  return 1 - t * t;
}

// ---------------------------------------------------------------------------------------
// Live petals (worklets). Each petal is reduced to 4 numbers per frame: its axis vector
// a (from You to the face, including sway, breathing and pull) and its width vector w
// (the normal, scaled by the petal's width; thinner when stretched).

/**
 * Live frame of every petal at time t (seconds) with pulls [x0, y0, x1, y1, ...] and You
 * pulled by (meX, meY). Returns 4 numbers per petal, then You's offset: [..., meX, meY].
 * Pulling You moves the heart and keeps every face where it is, so each petal's axis
 * loses You's offset (it stretches toward the face, as a pulled petal does).
 */
export function livePetals(
  petals: readonly PetalSpec[],
  t: number,
  pull: readonly number[],
  meX = 0,
  meY = 0,
): number[] {
  'worklet';
  const n = petals.length;
  const out = new Array<number>(n * 4 + 2);
  for (let p = 0; p < n; p++) {
    const s = petals[p];
    const theta = s.angle + MOTION.sway * Math.sin(t * s.swayRate + s.swayPhase);
    const len = s.length * (1 + MOTION.breath * Math.sin(t * s.breathRate + s.breathPhase));
    const ax = len * Math.cos(theta) + (pull[p * 2] || 0) - meX;
    const ay = len * Math.sin(theta) + (pull[p * 2 + 1] || 0) - meY;
    const la = Math.max(1, Math.sqrt(ax * ax + ay * ay));
    // Stretching keeps the area roughly: width shrinks with the square root of the stretch.
    const w = s.length * Math.sqrt(Math.min(1.6, len / la));
    out[p * 4] = ax;
    out[p * 4 + 1] = ay;
    out[p * 4 + 2] = (-ay / la) * w;
    out[p * 4 + 3] = (ax / la) * w;
  }
  out[n * 4] = meX;
  out[n * 4 + 1] = meY;
  return out;
}

/** Where You are in a live frame: the heart plus You's pull (the last two numbers). */
export function liveHeart(m: BloomMotion, live: readonly number[]): [number, number] {
  'worklet';
  const k = m.petals.length * 4;
  return [m.cx + (live[k] || 0), m.cy + (live[k + 1] || 0)];
}

/** All petal edges as one path. */
export function edgesPath(m: BloomMotion, live: readonly number[]): string {
  'worklet';
  let d = '';
  const pts = new Array<number>(16);
  const [cx, cy] = liveHeart(m, live);
  for (let p = 0; p < m.petals.length; p++) {
    const v = m.petals[p].v;
    const ax = live[p * 4];
    const ay = live[p * 4 + 1];
    const wx = live[p * 4 + 2];
    const wy = live[p * 4 + 3];
    for (let i = 0; i < 8; i++) {
      pts[i * 2] = cx + PETAL_U[i] * ax + v[i] * wx;
      pts[i * 2 + 1] = cy + PETAL_U[i] * ay + v[i] * wy;
    }
    d += closedCurve(pts);
  }
  return d;
}

/** All contour lines as one path. They shimmer with time t. */
export function contoursPath(m: BloomMotion, live: readonly number[], t: number): string {
  'worklet';
  let d = '';
  const edge = new Array<number>(16);
  const pts = new Array<number>(16);
  const scales = m.contourScales;
  const [cx, cy] = liveHeart(m, live);
  for (let p = 0; p < m.petals.length; p++) {
    const s = m.petals[p];
    const ax = live[p * 4];
    const ay = live[p * 4 + 1];
    const wx = live[p * 4 + 2];
    const wy = live[p * 4 + 3];
    for (let i = 0; i < 8; i++) {
      edge[i * 2] = cx + PETAL_U[i] * ax + s.v[i] * wx;
      edge[i * 2 + 1] = cy + PETAL_U[i] * ay + s.v[i] * wy;
    }
    const px = cx + PINCH_U * ax + PINCH_V * s.side * wx;
    const py = cy + PINCH_U * ay + PINCH_V * s.side * wy;
    const wave = (TAU / MOTION.shimmerPeriod) * t + s.shimmerPhase;
    for (let k = 0; k < scales.length; k++) {
      for (let i = 0; i < 8; i++) {
        const f = scales[k] + MOTION.shimmer * Math.sin(wave + k * 1.7 + i * 0.9);
        pts[i * 2] = px + (edge[i * 2] - px) * f;
        pts[i * 2 + 1] = py + (edge[i * 2 + 1] - py) * f;
      }
      d += closedCurve(pts);
    }
  }
  return d;
}

/**
 * Points of the live thread: from the static thread's last point before You, through You,
 * a loop through every petal, back through You, to the static thread's first point after
 * You. With nobody, it just passes through You.
 */
export function threadLoopPoints(m: BloomMotion, live: readonly number[]): number[] {
  'worklet';
  const [cx, cy] = liveHeart(m, live);
  const out: number[] = [m.threadPrev[0], m.threadPrev[1], cx, cy];
  for (let j = 0; j < m.loopOrder.length; j++) {
    const p = m.loopOrder[j];
    const side = m.petals[p].loopSide;
    const ax = live[p * 4];
    const ay = live[p * 4 + 1];
    const wx = live[p * 4 + 2];
    const wy = live[p * 4 + 3];
    for (let i = 0; i < 3; i++) {
      out.push(cx + LOOP_U[i] * ax + LOOP_V[i] * side * wx, cy + LOOP_U[i] * ay + LOOP_V[i] * side * wy);
    }
  }
  if (m.loopOrder.length > 0) out.push(cx, cy);
  out.push(m.threadNext[0], m.threadNext[1]);
  return out;
}

/** The live part of the thread as a path; its ends meet the static thread's ends. */
export function threadLoopPath(m: BloomMotion, live: readonly number[]): string {
  'worklet';
  return openCurve(threadLoopPoints(m, live), m.threadPrev2[0], m.threadPrev2[1], m.threadNext2[0], m.threadNext2[1]);
}

// ---------------------------------------------------------------------------------------
// Joins: the hand-drawn thread between two faces that I introduced to each other. It runs round You
// on the shorter side, dips towards You so it passes inside the faces between the two, and
// follows both when they sway or are pulled.

/** `a` and `b`: petal indexes. `turn`: the way round from a to b at rest, radians. `swings`: its waves. */
export type JoinSpec = { a: number; b: number; turn: number; swings: number[] };

const JOIN_STEPS = 9;
/** How far a join swings to either side of its way, px. */
const JOIN_SWING = 5;
/** How far it dips towards You, at most (a part of its distance from You), when it goes half way round. */
const JOIN_DIP = 0.5;
/** It never comes closer to You than this: your face (40) and its ring. */
const JOIN_CLEAR = 64;

/** The pairs whose two faces are both petals; a pair with one of them in the ribbon is not drawn. */
export function joinSpecs(petals: readonly PetalSpec[], pairs: readonly { a: string; b: string }[]): JoinSpec[] {
  return pairs.flatMap(({ a, b }) => {
    const [i, j] = [petals.findIndex((p) => p.id === a), petals.findIndex((p) => p.id === b)];
    if (i < 0 || j < 0 || i === j) return [];
    let side = hash01(a + b, 'side') < 0.5 ? -1 : 1;
    const swings = Array.from({ length: JOIN_STEPS + 1 }, (_, k) => {
      side = -side;
      return k === 0 || k === JOIN_STEPS ? 0 : side * JOIN_SWING * (0.45 + 0.55 * hash01(a + b, `swing${k}`));
    });
    return [{ a: i, b: j, turn: angleDiff(petals[i].angle, petals[j].angle), swings }];
  });
}

/** One join in a live frame, as far as `part` (0 to 1) of its way from the first face to the second. */
export function joinPath(m: BloomMotion, join: JoinSpec, live: readonly number[], part = 1): string {
  'worklet';
  if (part <= 0) return '';
  const [cx, cy] = liveHeart(m, live);
  const ax = live[join.a * 4];
  const ay = live[join.a * 4 + 1];
  const bx = live[join.b * 4];
  const by = live[join.b * 4 + 1];
  const ra = Math.sqrt(ax * ax + ay * ay);
  const rb = Math.sqrt(bx * bx + by * by);
  const from = Math.atan2(ay, ax);
  let turn = Math.atan2(by, bx) - from;
  // The same way round as at rest, whatever a pull does.
  turn += Math.round((join.turn - turn) / TAU) * TAU;
  const dip = JOIN_DIP * Math.min(1, Math.abs(join.turn) / (Math.PI * 0.75));
  const steps = Math.max(1, Math.ceil(part * JOIN_STEPS));
  const pts = new Array<number>((steps + 1) * 2);
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(part, i / JOIN_STEPS);
    const reach = (ra + (rb - ra) * t) * (1 - dip * Math.sin(Math.PI * t));
    // Near a face that was pulled over You the way stays as it is: the faces are drawn on top.
    const r = Math.max(reach, Math.min(JOIN_CLEAR, ra, rb)) + join.swings[i] * Math.min(1, part * JOIN_STEPS - i + 1);
    const angle = from + turn * t;
    pts[i * 2] = cx + Math.cos(angle) * r;
    pts[i * 2 + 1] = cy + Math.sin(angle) * r;
  }
  return openCurve(pts);
}

// ---------------------------------------------------------------------------------------
// Layout (JS thread, cached)

function nameWidth({ firstName, helps }: BloomPerson, node: NodeMetrics): number {
  const line = helpLine(helps, node) ?? '';
  const words = Math.max(Math.max(1, firstName.length) * node.charWidth, line.length * (node.lineCharWidth ?? 0));
  return Math.min(node.maxNameWidth, words) + node.namePadX * 2;
}

/** Height of a face with its name: the node is centred on the petal tip (.mf-bloom-node). */
function nodeHeight(node: NodeMetrics): number {
  return node.avatar + node.gap + node.nameHeight;
}

function boxAt(x: number, y: number, halfW: number, node: NodeMetrics): Box {
  const h = nodeHeight(node);
  return { left: x - halfW, right: x + halfW, top: y - h / 2 - node.halo, bottom: y + h / 2 };
}

function boxesOverlap(a: Box, b: Box, gap: number): boolean {
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

function boxDistance(b: Box, x: number, y: number): number {
  const dx = Math.max(b.left - x, 0, x - b.right);
  const dy = Math.max(b.top - y, 0, y - b.bottom);
  return Math.sqrt(dx * dx + dy * dy);
}

type Reach = { min: number; max: number };

function reachFor(
  angle: number,
  halfW: number,
  cx: number,
  cy: number,
  input: BloomInput,
): Reach {
  const { node } = input;
  const h = nodeHeight(node);
  const xMin = MARGIN_X + halfW;
  const xMax = input.width - MARGIN_X - halfW;
  const yMin = input.topClear + MARGIN_Y + h / 2 + node.halo;
  const yMax = input.bottomClear - MARGIN_Y - h / 2;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let max = 0;
  if (cx >= xMin && cx <= xMax && cy >= yMin && cy <= yMax) {
    const tx = c > 1e-9 ? (xMax - cx) / c : c < -1e-9 ? (xMin - cx) / c : Infinity;
    const ty = s > 1e-9 ? (yMax - cy) / s : s < -1e-9 ? (yMin - cy) / s : Infinity;
    max = Math.min(tx, ty);
  }
  // Closest the face may come to You without touching your avatar and halo.
  let min = 0;
  while (min < 400 && boxDistance(boxAt(cx + c * min, cy + s * min, halfW, node), cx, cy) < node.meRadius + FACE_GAP) {
    min += 1;
  }
  return { min, max };
}

/**
 * Turns the whole ring by up to a quarter slot when that lets the petals keep their
 * length on this screen, and keeps them off the straight up, down, left and right lines.
 * A tall phone has more room on the diagonals; both frames draw no petal within about
 * 15 degrees of those lines (4 people make an X, not a +). Turning costs a little, so the
 * ring stays where the ids put it unless turning buys something.
 */
function turnToFit(
  angles: number[],
  lengths: number[],
  halfW: number[],
  cx: number,
  cy: number,
  input: BloomInput,
  scale: number,
): number[] {
  const n = angles.length;
  if (n === 0) return angles;
  const limit = TAU / n / 4;
  const steps = 12;
  const costPerRadian = TURN_COST * PETAL_REACH * scale;
  const axisCost = AXIS_COST * PETAL_REACH * scale;
  const score = (turn: number) => {
    let lost = 0;
    for (let i = 0; i < n; i++) {
      const a = angles[i] + turn;
      const { min, max } = reachFor(a, halfW[i], cx, cy, input);
      lost += Math.max(0, lengths[i] - max);
      // No room for this face between You and the edge: any turn that makes room is worth it.
      lost += NO_ROOM_COST * Math.max(0, min - max);
      const toAxis = Math.abs(angleDiff(Math.round(a / (Math.PI / 2)) * (Math.PI / 2), a));
      lost += axisCost * Math.max(0, AXIS_CLEAR - toAxis);
    }
    return lost + costPerRadian * Math.abs(turn);
  };
  let best = 0;
  let bestScore = score(0);
  for (let k = 1; k <= steps; k++) {
    for (const turn of [(limit * k) / steps, (-limit * k) / steps]) {
      const sc = score(turn);
      if (sc < bestScore - 0.5) {
        best = turn;
        bestScore = sc;
      }
    }
  }
  return angles.map((a) => wrapAngle(a + best));
}

/**
 * Where You sit: in the band between the search bar and the All people pill, as far down
 * it as on the frame (420 of 844), moved up or down only if a face could not fit otherwise.
 */
function heartY(input: BloomInput): number {
  const { node } = input;
  const h = nodeHeight(node);
  const want = input.topClear + (input.bottomClear - input.topClear) * HEART_IN_BAND;
  const room = node.meRadius + FACE_GAP + h; // a face straight above or below You
  const lo = input.topClear + MARGIN_Y + room + node.halo;
  const hi = input.bottomClear - MARGIN_Y - room - node.halo;
  if (lo > hi) {
    const middle = (input.topClear + input.bottomClear) / 2;
    // One face: it needs room on one side of You only.
    return input.people.length === 1 ? Math.max(middle, Math.min(lo, input.bottomClear - node.meRadius - MARGIN_Y)) : middle;
  }
  return Math.min(hi, Math.max(lo, want));
}

/**
 * The last resort on small screens, where moving faces along their petals is not enough
 * (8 people at 320 by 568): push every pair of faces that still touch apart along the line
 * between them, by half the smaller overlap each, then put each face back inside the
 * screen, inside the band and clear of You. Repeats until nothing touches (or
 * SEPARATE_ROUNDS). Faces that never touched keep their angle and length exactly.
 */
function separateFaces(
  angles: number[],
  lengths: number[],
  halfW: number[],
  cx: number,
  cy: number,
  input: BloomInput,
): void {
  const { node } = input;
  const n = angles.length;
  const h = nodeHeight(node);
  const xs = angles.map((a, i) => cx + Math.cos(a) * lengths[i]);
  const ys = angles.map((a, i) => cy + Math.sin(a) * lengths[i]);
  const yMin = input.topClear + MARGIN_Y + h / 2 + node.halo;
  const yMax = input.bottomClear - MARGIN_Y - h / 2;
  const touched = new Array<boolean>(n).fill(false);
  for (let round = 0; round < SEPARATE_ROUNDS; round++) {
    let clash = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = boxAt(xs[i], ys[i], halfW[i], node);
        const b = boxAt(xs[j], ys[j], halfW[j], node);
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left) + FACE_GAP;
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + FACE_GAP;
        if (ox <= 0 || oy <= 0) continue;
        clash = true;
        touched[i] = true;
        touched[j] = true;
        let vx = xs[j] - xs[i];
        let vy = ys[j] - ys[i];
        const m = Math.hypot(vx, vy) || 1;
        vx /= m;
        vy /= m;
        const push = Math.min(ox, oy) / 2 + 0.5;
        xs[i] -= vx * push;
        ys[i] -= vy * push;
        xs[j] += vx * push;
        ys[j] += vy * push;
      }
    }
    if (!clash) break;
    for (let i = 0; i < n; i++) {
      if (!touched[i]) continue;
      xs[i] = Math.min(input.width - MARGIN_X - halfW[i], Math.max(MARGIN_X + halfW[i], xs[i]));
      ys[i] = Math.min(yMax, Math.max(yMin, ys[i]));
      const a = Math.atan2(ys[i] - cy, xs[i] - cx);
      const min = reachFor(a, halfW[i], cx, cy, input).min;
      if (Math.hypot(xs[i] - cx, ys[i] - cy) < min) {
        xs[i] = cx + Math.cos(a) * min;
        ys[i] = cy + Math.sin(a) * min;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (!touched[i]) continue;
    angles[i] = wrapAngle(Math.atan2(ys[i] - cy, xs[i] - cx));
    lengths[i] = Math.hypot(xs[i] - cx, ys[i] - cy);
  }
}

function mapFramePoint(p: FramePoint, cx: number, cy: number, sx: number, sy: number, k: number): [number, number] {
  const fx = p[2] ? k : sx;
  const fy = p[2] ? k : sy;
  return [cx + (p[0] - FRAME.cx) * fx, cy + (p[1] - FRAME.cy) * fy];
}

function computeLayout(input: BloomInput, key: string): BloomLayout {
  const { width, height, node } = input;
  const cx = width / 2;
  const cy = heartY(input);
  const sx = width / FRAME.width;
  const sy = height / FRAME.height;
  // The bloom grows with the smaller of the width and the band (fixes handoff F10), so it
  // fits both ways. 1 on the frame (390 wide, 576 band), where the typical petal is 165.
  const band = input.bottomClear - input.topClear;
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(width, band) / FRAME.width));

  // Unique ids only: a repeated id would draw two petals for one person.
  const seen = new Set<string>();
  const petalPeople: BloomPerson[] = [];
  for (const p of input.people) {
    if (petalPeople.length >= (input.maxPetals ?? MAX_PETALS)) break;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    petalPeople.push(p);
  }
  const n = petalPeople.length;
  const ids = petalPeople.map((p) => p.id);
  const halfW = petalPeople.map((p) => Math.max(node.avatar / 2 + node.halo, nameWidth(p, node) / 2));
  const lengths = petalPeople.map((p) => PETAL_REACH * scale * (0.78 + 0.34 * hash01(p.id, 'length')));
  const angles = turnToFit(petalAngles(ids), lengths, halfW, cx, cy, input, scale);
  const reach = angles.map((a, i) => reachFor(a, halfW[i], cx, cy, input));
  const clampLength = (i: number) => {
    const r = reach[i];
    lengths[i] = r.max < r.min ? r.min : Math.min(r.max, Math.max(r.min, lengths[i]));
  };
  for (let i = 0; i < n; i++) clampLength(i);

  // Faces and names must not touch: move the shorter petal in and the longer one out;
  // when neither can move, open the angle between them a little.
  const boxes = () => angles.map((a, i) => boxAt(cx + Math.cos(a) * lengths[i], cy + Math.sin(a) * lengths[i], halfW[i], node));
  for (let iter = 0; iter < 120; iter++) {
    const b = boxes();
    let clash = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (!boxesOverlap(b[i], b[j], FACE_GAP)) continue;
        clash = true;
        const [short, long] = lengths[i] <= lengths[j] ? [i, j] : [j, i];
        let moved = false;
        if (lengths[short] - 3 >= reach[short].min) {
          lengths[short] -= 3;
          moved = true;
        }
        if (lengths[long] + 3 <= reach[long].max) {
          lengths[long] += 3;
          moved = true;
        }
        if (!moved) {
          const dir = angleDiff(angles[i], angles[j]) >= 0 ? 1 : -1;
          angles[i] = wrapAngle(angles[i] - dir * 0.02);
          angles[j] = wrapAngle(angles[j] + dir * 0.02);
          reach[i] = reachFor(angles[i], halfW[i], cx, cy, input);
          reach[j] = reachFor(angles[j], halfW[j], cx, cy, input);
          clampLength(i);
          clampLength(j);
        }
      }
    }
    if (!clash) break;
  }

  // Small screens: push faces that still touch apart, in screen space (separateFaces).
  separateFaces(angles, lengths, halfW, cx, cy, input);

  // Pinch sides alternate around the bloom.
  const around = angles.map((a, i) => i).sort((a, b) => angles[a] - angles[b]);
  const side = new Array<number>(n);
  around.forEach((idx, k) => {
    side[idx] = k % 2 === 0 ? 1 : -1;
  });

  // The thread comes in from the bottom left and visits the petals clockwise, starting a
  // quarter turn past the direction it came from (as in Network.html).
  const inNear = mapFramePoint(THREAD_IN[THREAD_IN.length - 1], cx, cy, sx, sy, scale);
  const entry = Math.atan2(inNear[1] - cy, inNear[0] - cx);
  const start = wrapAngle(entry + Math.PI / 2);
  const loopOrder = angles
    .map((a, i) => i)
    .sort((a, b) => wrapAngle(angles[a] - start) - wrapAngle(angles[b] - start));
  const loopSide = new Array<number>(n);
  loopOrder.forEach((idx, k) => {
    loopSide[idx] = k % 2 === 0 ? 1 : -1;
  });

  const widthFor = n <= FEW_CONTOURS_UP_TO ? WIDTH_FEW : WIDTH_MANY;
  const petals: PetalSpec[] = petalPeople.map((p, i) => {
    const gw = widthFor * (0.9 + 0.2 * hash01(p.id, 'width'));
    return {
      id: p.id,
      angle: angles[i],
      length: lengths[i],
      v: PETAL_V.map((v, a) => (PETAL_JITTERED[a] ? v * gw * (0.8 + 0.4 * hash01(p.id, `v${a}`)) : v)),
      side: side[i],
      loopSide: loopSide[i],
      swayRate: TAU / (6.5 + 2 * hash01(p.id, 'swayRate')),
      swayPhase: TAU * hash01(p.id, 'swayPhase'),
      breathRate: TAU / (4.5 + 1.5 * hash01(p.id, 'breathRate')),
      breathPhase: TAU * hash01(p.id, 'breathPhase'),
      shimmerPhase: TAU * hash01(p.id, 'shimmer'),
    };
  });

  const contourScales = contourScalesFor(n);
  const ribbonLines = ribbonLineCount(input.people.length);

  // Static thread ends, with tangents at You matched to the loop at rest.
  const leadIn = THREAD_IN.flatMap((p) => mapFramePoint(p, cx, cy, sx, sy, scale));
  const leadOut = THREAD_OUT.flatMap((p) => mapFramePoint(p, cx, cy, sx, sy, scale));
  const motionBase: BloomMotion = {
    cx,
    cy,
    petals,
    loopOrder,
    contourScales,
    threadPrev: [leadIn[leadIn.length - 2], leadIn[leadIn.length - 1]],
    threadNext: [leadOut[0], leadOut[1]],
    threadPrev2: [leadIn[leadIn.length - 4], leadIn[leadIn.length - 3]],
    threadNext2: [leadOut[2], leadOut[3]],
  };
  // The static thread stops one point short of You on each side; the live thread
  // (threadLoopPath) draws the rest, so it follows You when You are pulled. At rest the two
  // together draw the same curve as one path through You.
  const threadEndsPath = openCurve(leadIn, undefined, undefined, cx, cy) + openCurve(leadOut, cx, cy);

  // Ribbon: evenly spaced between the two boundary curves, scaled with the screen.
  const edges = ribbonLines > RIBBON_FEW ? RIBBON_EDGES.many : RIBBON_EDGES.few;
  let ribbonPath = '';
  for (let j = 0; j < ribbonLines; j++) {
    const f = ribbonLines === 1 ? 0 : j / (ribbonLines - 1);
    const pts: number[] = [];
    for (let i = 0; i < edges[0].length; i += 2) {
      const x = edges[0][i] + (edges[1][i] - edges[0][i]) * f;
      const y = edges[0][i + 1] + (edges[1][i + 1] - edges[0][i + 1]) * f;
      pts.push(cx + (x - FRAME.cx) * sx, cy + (y - FRAME.cy) * sy);
    }
    ribbonPath += openCurve(pts);
  }

  // Soft shapes: the frame's three, scaled with the bloom about You. The small one sits
  // beside the face nearest the lower right, as it sits beside Noor in Network.html. With words
  // under the name it stands over them: their ground would cut a straight edge into the shape.
  let slateShift: [number, number] = [0, 0];
  if (n > 0) {
    const want = Math.atan2(SLATE_AT[1] - FRAME.cy, SLATE_AT[0] - FRAME.cx);
    let best = 0;
    for (let i = 1; i < n; i++) {
      if (Math.abs(angleDiff(angles[i], want)) < Math.abs(angleDiff(angles[best], want))) best = i;
    }
    const tipX = cx + Math.cos(angles[best]) * lengths[best];
    const tipY = cy + Math.sin(angles[best]) * lengths[best] - (node.gap + node.nameHeight) / 2;
    const lift = (node.lines ?? 0) > 0 ? Math.max(0, SLATE_FOOT * scale - node.avatar / 2 - node.gap) : 0;
    slateShift = [tipX - SLATE_BESIDE * scale - (cx + (SLATE_AT[0] - FRAME.cx) * scale), tipY - lift - (cy + (SLATE_AT[1] - FRAME.cy) * scale)];
  }
  const blobs: BlobSpec[] = BLOBS.map((b) => {
    const [ox, oy] = b.kind === 'slate' ? slateShift : [0, 0];
    const pts = b.pts.map((v, i) =>
      i % 2 === 0 ? cx + (v - FRAME.cx) * scale + ox : cy + (v - FRAME.cy) * scale + oy,
    );
    const xs = pts.filter((v, i) => i % 2 === 0);
    const ys = pts.filter((v, i) => i % 2 === 1);
    const pad = 12 * scale;
    const left = Math.floor(Math.min(...xs) - pad);
    const top = Math.floor(Math.min(...ys) - pad);
    const right = Math.ceil(Math.max(...xs) + pad);
    const bottom = Math.ceil(Math.max(...ys) + pad);
    const local = pts.map((v, i) => (i % 2 === 0 ? v - left : v - top));
    return {
      kind: b.kind,
      left,
      top,
      width: right - left,
      height: bottom - top,
      d: closedCurve(local),
      rate: TAU / b.period,
      phase: b.phase,
    };
  });

  return {
    ...motionBase,
    key,
    width,
    height,
    scale,
    ribbonLines,
    ribbonPath,
    threadEndsPath,
    blobs,
    nodeBoxes: boxes(),
    lineCount: n * (1 + contourScales.length) + ribbonLines + 1,
  };
}

const cache = new Map<string, BloomLayout>();
const CACHE_SIZE = 12;

/** Is everybody in the picture: inside the band and the screen, apart from each other and clear of You? */
export function everybodyFits(layout: BloomLayout, input: BloomInput): boolean {
  const { nodeBoxes: boxes, cx, cy } = layout;
  return boxes.every(
    (b, i) =>
      b.left >= 0 &&
      b.right <= input.width &&
      b.top >= input.topClear &&
      b.bottom <= input.bottomClear &&
      boxDistance(b, cx, cy) >= input.node.meRadius &&
      boxes.slice(i + 1).every((other) => !boxesOverlap(b, other, 0)),
  );
}

/**
 * The layout for the first of these sizes in which everybody fits. Where not even the last one does
 * (a short window at large text), that size with as many of the closest as fit: at least two.
 */
export function firstThatFits<T extends NodeMetrics>(input: Omit<BloomInput, 'node'>, sizes: readonly [T, ...T[]]): { layout: BloomLayout; node: T } {
  const placed = (node: T, maxPetals?: number) => ({ layout: getBloomLayout({ ...input, node, maxPetals }), node });
  const fits = sizes.find((node) => everybodyFits(placed(node).layout, { ...input, node }));
  if (fits) return placed(fits);
  const node = sizes[sizes.length - 1];
  for (let petals = Math.min(MAX_PETALS, input.people.length) - 1; petals >= 2; petals--) {
    const fewer = placed(node, petals);
    if (everybodyFits(fewer.layout, { ...input, node })) return fewer;
  }
  return placed(node);
}

/**
 * The bloom for a set of people on a screen. Cached: the same people on the same screen
 * return the same object, so revisiting the tab costs nothing and nobody moves.
 */
export function getBloomLayout(input: BloomInput): BloomLayout {
  const key = [
    input.width,
    input.height,
    input.topClear,
    input.bottomClear,
    Math.min(input.people.length, MAX_PETALS + 1),
    input.maxPetals ?? MAX_PETALS,
    Object.values(input.node).join(','),
    input.people
      .slice(0, MAX_PETALS)
      .map((p) => `${p.id}\u0001${p.firstName}\u0001${p.helps?.join('\u0002') ?? ''}`)
      .join('\u0002'),
  ].join('|');
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const layout = computeLayout(input, key);
  cache.set(key, layout);
  if (cache.size > CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return layout;
}
