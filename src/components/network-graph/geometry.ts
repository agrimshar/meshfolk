// Geometry of the map of my people (NetworkGraph). Pure functions with no React Native imports: they
// run in unit tests, on the JS thread (layout, once per set of people and screen size) and on the UI
// thread (the 'worklet' functions, while something moves).
//
// Places come from the reference drawing in mf/meshfolk-design-export/screens/html/Network.html (390
// by 844, You at 195,420): how far out the faces stand, that nobody stands straight up, down, left or
// right of You, and the three soft shapes, closed curves through 7 points. Its hairlines are gone: one
// thread runs from You to each person, drawn by the same hand as every other thread of the app
// (../hand/geometry.ts), and one between two people I introduced to each other.

import type { Glide } from './arrival';
import { helpLine } from './sizes';

export const TAU = Math.PI * 2;

/** The frames are drawn at 390 by 844 with You at (195, 420). */
export const FRAME = { width: 390, height: 844, cx: 195, cy: 420 } as const;

/** People who have a place on the map; everyone else is in All people. */
export const MAX_PETALS = 8;
/** A pulled face follows the finger up to this far (README "Pull": soft limit at 110px). */
export const PULL_LIMIT = 110;
/** A touch that moves less than this is a tap; more is a pull (fixes handoff F9: under 10px is a tap). */
export const TAP_SLOP = 10;
/** Idle motion: a few degrees of sway, a little breathing. */
export const MOTION = {
  /** Sway amplitude in radians (2 degrees). */
  sway: (2 * Math.PI) / 180,
  /** Breathing: the way to a face grows and shrinks by this fraction. */
  breath: 0.025,
  /** Soft shapes: scale wobble and turn (radians) of the slow morph. */
  morphScale: 0.05,
  morphTurn: (3 * Math.PI) / 180,
} as const;

/** The one person of a small network, and the empty place before them, stand up and to the right of You. */
const FIRST_ANGLE = -0.92;
/** How far out that is, of PETAL_REACH: the same for everybody, so the first person lands in the empty place. */
const FIRST_REACH = 0.95;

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
/** How far out a face stands in the frames; each person gets 0.78 to 1.12 of it (the frames run 123 to 188). */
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
/** Cost of turning the ring, in lengths lost per radian of turn. */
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
  /** Everyone you met, closest first. The first MAX_PETALS get a place. */
  people: readonly BloomPerson[];
  /** Fewer than MAX_PETALS, where they do not all fit (firstThatFits). */
  maxPetals?: number;
  node: NodeMetrics;
};

export type PetalSpec = {
  id: string;
  /** Direction from You to the middle of the face with its words, radians (0 = right, y down). */
  angle: number;
  /** Distance from You to there, at rest. */
  length: number;
  /** Their thread at rest: from the middle of You to the middle of the face. */
  span: number;
  /** Its waves, as [t, swing, t, swing, ...]: how far along (0 to 1), and how many px to the side. */
  waves: number[];
  /** How far its middle bows aside, to pass a face that is not its own, px. */
  bow: number;
  swayRate: number;
  swayPhase: number;
  breathRate: number;
  breathPhase: number;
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

/** What the UI thread needs while something moves. Small on purpose: it is copied to the UI runtime. */
export type BloomMotion = {
  cx: number;
  cy: number;
  petals: PetalSpec[];
  /** The middle of a face stands this far over the middle of its box: its name is under it. */
  lift: number;
  /** The ring of a face: a thread ends there. */
  ring: number;
  /** A new person takes a place, and everybody makes room (arrival.ts). */
  glide?: Glide;
};

export type BloomLayout = BloomMotion & {
  key: string;
  width: number;
  height: number;
  /** Nobody stands above or below this. */
  topClear: number;
  bottomClear: number;
  /** 1 on the 390 by 844 frame. */
  scale: number;
  blobs: BlobSpec[];
  /** Face and name boxes at rest, in people order. */
  nodeBoxes: Box[];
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
 * slot instead of reshuffling. One person alone takes the place that stood empty (FIRST_ANGLE).
 */
export function petalAngles(ids: readonly string[]): number[] {
  const n = ids.length;
  if (n === 0) return [];
  if (n === 1) return [wrapAngle(FIRST_ANGLE)];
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
// The live map (worklets): where everybody is right now, as 2 numbers for each person, the way from
// You to the middle of their box (sway, breathing, pull and a glide counted in).

/**
 * Everybody at time t (seconds) with pulls [x0, y0, x1, y1, ...] and You pulled by (meX, meY). Then
 * your own way from the heart at rest: [..., meX, meY]. Pulling You keeps every face where it is.
 * `glided`: how much of the way to the new places is done, 0 to 1 (`m.glide`).
 */
export function livePetals(m: BloomMotion, t: number, pull: readonly number[], meX = 0, meY = 0, glided = 1): number[] {
  'worklet';
  const n = m.petals.length;
  const out = new Array<number>(n * 2 + 2);
  const left = m.glide ? 1 - glided : 0;
  for (let p = 0; p < n; p++) {
    const s = m.petals[p];
    const from = m.glide?.from[p];
    const angle = s.angle + (from ? from.turn * left : 0);
    const length = s.length + (from ? from.further * left : 0);
    let sway = Math.sin(t * s.swayRate + s.swayPhase);
    let breath = Math.sin(t * s.breathRate + s.breathPhase);
    if (from && left > 0) {
      const { was } = from;
      sway += (Math.sin(t * was.swayRate + was.swayPhase) - sway) * left;
      breath += (Math.sin(t * was.breathRate + was.breathPhase) - breath) * left;
    }
    const theta = angle + MOTION.sway * sway;
    const len = length * (1 + MOTION.breath * breath);
    out[p * 2] = len * Math.cos(theta) + (pull[p * 2] || 0) - meX;
    out[p * 2 + 1] = len * Math.sin(theta) + (pull[p * 2 + 1] || 0) - meY;
  }
  out[n * 2] = meX + (m.glide ? m.glide.heart[0] * left : 0);
  out[n * 2 + 1] = meY + (m.glide ? m.glide.heart[1] * left : 0);
  return out;
}

/** Where You are in a live map. */
export function liveHeart(m: BloomMotion, live: readonly number[]): [number, number] {
  'worklet';
  const k = m.petals.length * 2;
  return [m.cx + (live[k] || 0), m.cy + (live[k + 1] || 0)];
}

// ---------------------------------------------------------------------------------------
// The thread from You to each person (worklets, but for its waves)

/** It leaves You at the ring round your face (GlowRing: radius 45.5, 3px wide). */
export const ME_RING = 47;
/** One wave of a thread is about this long and swings this far, as in ../hand/geometry.ts. */
const WAVE = 34;
const SWING = 4;

/** The waves of a thread `length` long, from this seed: loose, to one side and then the other. */
function wavesFor(length: number, seed: string): number[] {
  const out = [0, 0];
  const count = Math.round(length / WAVE);
  // A short wave swings less: at full height it would be a step.
  const swing = SWING * Math.min(1, length / (count + 1) / (WAVE * 0.75));
  let side = hash01(seed, 'side') < 0.5 ? -1 : 1;
  for (let i = 1; i <= count; i++) {
    out.push((i + 0.36 * (hash01(seed, `t${i}`) - 0.5)) / (count + 1), side * swing * (0.55 + 0.45 * hash01(seed, `swing${i}`)));
    side = -side;
  }
  return [...out, 1, 0];
}

/** How far the waves stand to the side at `u`, 0 to 1 of the way. */
function waveAt(waves: readonly number[], u: number): number {
  'worklet';
  for (let k = 2; k < waves.length; k += 2) {
    if (u > waves[k]) continue;
    const x = (u - waves[k - 2]) / Math.max(1e-6, waves[k] - waves[k - 2]);
    return waves[k - 1] + (waves[k + 1] - waves[k - 1]) * x * x * (3 - 2 * x);
  }
  return 0;
}

/**
 * The thread to person `p` in a live map, as far as `part` (0 to 1) of its way from You. It ends at
 * the ring of the face. Pulled long it runs taut, without its waves; pushed in it hangs looser.
 */
export function threadPoints(m: BloomMotion, p: number, live: readonly number[], part = 1): number[] {
  'worklet';
  const { waves, bow, span } = m.petals[p];
  const [cx, cy] = liveHeart(m, live);
  const ax = live[p * 2];
  const ay = live[p * 2 + 1] - m.lift;
  const length = Math.max(1, Math.sqrt(ax * ax + ay * ay));
  const from = ME_RING / length;
  const way = 1 - m.ring / length - from;
  if (part <= 0 || way <= 0) return [];
  const slack = Math.max(0, Math.min(1.6, 1 + 3 * (1 - length / span)));
  const out: number[] = [];
  const to = (u: number) => {
    const along = from + way * u;
    const aside = ((waveAt(waves, u) + bow * Math.sin(Math.PI * u)) * slack) / length;
    out.push(cx + ax * along - ay * aside, cy + ay * along + ax * aside);
  };
  to(0);
  for (let k = 2; k < waves.length; k += 2) {
    const middle = (waves[k - 2] + waves[k]) / 2;
    if (middle < part) to(middle);
    if (waves[k] < part) to(waves[k]);
  }
  to(part);
  return out;
}

/** The threads to everybody as one path. `part(p)`: how far the one to person `p` is drawn. */
export function threadsPath(m: BloomMotion, live: readonly number[], part?: (p: number) => number): string {
  'worklet';
  let d = '';
  for (let p = 0; p < m.petals.length; p++) d += openCurve(threadPoints(m, p, live, part ? part(p) : 1));
  return d;
}

// ---------------------------------------------------------------------------------------
// Joins: the thread between two faces that I introduced to each other. It runs round You, dips towards
// You so it passes inside the faces between the two, and follows both when they sway or are pulled.
// Of the ways it could take it has the first that leaves everybody else's face alone.

/**
 * `a` and `b`: petal indexes. `turn`: the way round from a to b at rest, radians. `dip`: how far it
 * comes in towards You half way, as a part of its distance (less than 0: it goes out). `swings`: its waves.
 */
export type JoinSpec = { a: number; b: number; turn: number; dip: number; swings: number[] };

const JOIN_STEPS = 9;
/** How far a join swings to either side of its way, px, where one step of it is this long or longer. Less where it bends close round You. */
const JOIN_SWING = 5;
const JOIN_WAVE = 22;
/** How far it dips when it goes half way round, if nobody stands in its way. */
const JOIN_DIP = 0.5;
/** The other ways it may take, in this order: flatter, deeper, close round You (over 1), then outside the faces. */
const JOIN_DIPS = [0.25, 0, 0.65, 0.8, 1.2, 1.8, -0.2, -0.35, -0.5];
/** The other way round You is no detour from this turn on. */
const JOIN_ROUND = Math.PI * 0.55;
/** It never comes closer to You than this: your face (40) and its ring. */
const JOIN_CLEAR = 56;
/** What a thread leaves free round a face that is not its own, px. */
const THREAD_ROOM = 8;
const BOWS = [0, 12, -12, 24, -24, 36, -36];

/** The points of one join in a live map, as far as `part` (0 to 1) of its way from the first face to the second. */
export function joinPoints(m: BloomMotion, join: JoinSpec, live: readonly number[], part = 1): number[] {
  'worklet';
  if (part <= 0) return [];
  const [cx, cy] = liveHeart(m, live);
  const ax = live[join.a * 2];
  const ay = live[join.a * 2 + 1] - m.lift;
  const bx = live[join.b * 2];
  const by = live[join.b * 2 + 1] - m.lift;
  const ra = Math.sqrt(ax * ax + ay * ay);
  const rb = Math.sqrt(bx * bx + by * by);
  const from = Math.atan2(ay, ax);
  let turn = Math.atan2(by, bx) - from;
  // The same way round as at rest, whatever a pull does.
  turn += Math.round((join.turn - turn) / TAU) * TAU;
  const steps = Math.max(1, Math.ceil(part * JOIN_STEPS));
  const pts = new Array<number>((steps + 1) * 2);
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(part, i / JOIN_STEPS);
    const reach = (ra + (rb - ra) * t) * (1 - join.dip * Math.sin(Math.PI * t));
    // Near a face that was pulled over You the way stays as it is: the faces are drawn on top.
    const way = Math.max(reach, Math.min(JOIN_CLEAR, ra, rb));
    const step = Math.min(1, (Math.abs(turn) * way) / JOIN_STEPS / JOIN_WAVE);
    const r = way + join.swings[i] * step * Math.min(1, part * JOIN_STEPS - i + 1);
    const angle = from + turn * t;
    pts[i * 2] = cx + Math.cos(angle) * r;
    pts[i * 2 + 1] = cy + Math.sin(angle) * r;
  }
  return pts;
}

export function joinPath(m: BloomMotion, join: JoinSpec, live: readonly number[], part = 1): string {
  'worklet';
  return openCurve(joinPoints(m, join, live, part));
}

/** The pairs whose two faces are both on the map, each with the way its thread takes. */
export function joinSpecs(layout: BloomLayout, pairs: readonly { a: string; b: string }[]): JoinSpec[] {
  const { petals, nodeBoxes } = layout;
  const rest = livePetals(layout, 0, []);
  return pairs.flatMap(({ a, b }) => {
    const [i, j] = [petals.findIndex((p) => p.id === a), petals.findIndex((p) => p.id === b)];
    if (i < 0 || j < 0 || i === j) return [];
    let side = hash01(a + b, 'side') < 0.5 ? -1 : 1;
    const swings = Array.from({ length: JOIN_STEPS + 1 }, (_, k) => {
      side = -side;
      return k === 0 || k === JOIN_STEPS ? 0 : side * JOIN_SWING * (0.45 + 0.55 * hash01(a + b, `swing${k}`));
    });
    const others = nodeBoxes.filter((_, k) => k !== i && k !== j);
    const short = angleDiff(petals[i].angle, petals[j].angle);
    const ways = [JOIN_DIP * Math.min(1, Math.abs(short) / (Math.PI * 0.75)), ...JOIN_DIPS].map((dip) => ({ turn: short, dip }));
    if (Math.abs(short) > JOIN_ROUND) {
      const long = short - Math.sign(short) * TAU;
      ways.push(...[JOIN_DIP, ...JOIN_DIPS].map((dip) => ({ turn: long, dip })));
    }
    const specs = ways.map((way) => ({ a: i, b: j, ...way, swings }));
    return [firstWithRoom(specs, (spec) => roomAlong(joinPoints(layout, spec, rest), others, layout))];
  });
}

/** Where to press a join: on it, near its middle, as far from every face as it gets. */
export function joinMiddle(layout: BloomLayout, join: JoinSpec): { x: number; y: number } {
  const pts = alongPoints(joinPoints(layout, join, livePetals(layout, 0, [])));
  const middle = pts.slice(Math.floor(pts.length * 0.25), Math.ceil(pts.length * 0.75));
  const free = ([x, y]: readonly [number, number]) =>
    Math.min(Math.hypot(x - layout.cx, y - layout.cy) - ME_RING, ...layout.nodeBoxes.map((b) => boxRoom(b, x, y)));
  const [x, y] = middle.reduce((best, at) => (free(at) > free(best) ? at : best));
  return { x, y };
}

/** The first of these ways that leaves enough room; if none does, the one that leaves most. */
function firstWithRoom<T>(ways: readonly T[], room: (way: T) => number): T {
  let best = ways[0];
  let most = -Infinity;
  for (const way of ways) {
    const left = room(way);
    if (left >= THREAD_ROOM) return way;
    if (left > most) [best, most] = [way, left];
  }
  return best;
}

/** The points of a drawn line, and three between each two. */
function alongPoints(pts: readonly number[]): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    for (let k = 0; k < 4; k++) out.push([pts[i] + ((pts[i + 2] - pts[i]) * k) / 4, pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * k) / 4]);
  }
  out.push([pts[pts.length - 2], pts[pts.length - 1]]);
  return out;
}

/** The room a line leaves to these boxes, px. Less than nothing: how deep it runs behind one, or how far it leaves the map. */
function roomAlong(pts: readonly number[], boxes: readonly Box[], { width, topClear, bottomClear }: BloomLayout): number {
  return alongPoints(pts).reduce((least, [x, y]) => {
    const inside = Math.min(x, width - x, y - topClear, bottomClear - y);
    return Math.min(least, inside < 0 ? inside : Infinity, ...boxes.map((b) => boxRoom(b, x, y)));
  }, Infinity);
}

/** The way from a point to a box; inside it, less than nothing. */
function boxRoom(b: Box, x: number, y: number): number {
  return boxDistance(b, x, y) || -Math.min(x - b.left, b.right - x, y - b.top, b.bottom - y);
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
 * The last resort on small screens, where moving faces in and out is not enough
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

function computeLayout(input: BloomInput, key: string): BloomLayout {
  const { width, height, node } = input;
  const cx = width / 2;
  const cy = heartY(input);
  // The bloom grows with the smaller of the width and the band (fixes handoff F10), so it
  // fits both ways. 1 on the frame (390 wide, 576 band), where the typical petal is 165.
  const band = input.bottomClear - input.topClear;
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(width, band) / FRAME.width));

  // Unique ids only: a repeated id would draw one person twice.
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
  // One person alone stands where the place stood empty, whoever they are: as wide as a name may get.
  const widest = node.maxNameWidth / 2 + node.namePadX;
  const halfW = petalPeople.map((p) => Math.max(node.avatar / 2 + node.halo, n === 1 ? widest : nameWidth(p, node) / 2));
  const lengths = petalPeople.map((p) => PETAL_REACH * scale * (n === 1 ? FIRST_REACH : 0.78 + 0.34 * hash01(p.id, 'length')));
  const angles = turnToFit(petalAngles(ids), lengths, halfW, cx, cy, input, scale);
  const reach = angles.map((a, i) => reachFor(a, halfW[i], cx, cy, input));
  const clampLength = (i: number) => {
    const r = reach[i];
    lengths[i] = r.max < r.min ? r.min : Math.min(r.max, Math.max(r.min, lengths[i]));
  };
  for (let i = 0; i < n; i++) clampLength(i);

  // Faces and names must not touch: move the nearer face in and the farther one out;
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

  const nodeBoxes = boxes();
  const map: Omit<BloomLayout, 'petals' | 'blobs'> = {
    key,
    width,
    height,
    topClear: input.topClear,
    bottomClear: input.bottomClear,
    scale,
    cx,
    cy,
    lift: (node.gap + node.nameHeight) / 2,
    ring: node.avatar / 2 + node.halo,
    nodeBoxes,
  };
  const petals: PetalSpec[] = petalPeople.map((p, i) => {
    // One person hangs and sways as the empty place did in which they came to stand.
    const seed = petalPeople.length === 1 ? 'first' : p.id;
    const [ax, ay] = [Math.cos(angles[i]) * lengths[i], Math.sin(angles[i]) * lengths[i] - map.lift];
    const span = Math.hypot(ax, ay);
    return {
      id: p.id,
      angle: angles[i],
      length: lengths[i],
      span,
      waves: wavesFor(span - ME_RING - map.ring, seed),
      bow: 0,
      swayRate: TAU / (6.5 + 2 * hash01(seed, 'swayRate')),
      swayPhase: TAU * hash01(seed, 'swayPhase'),
      breathRate: TAU / (4.5 + 1.5 * hash01(seed, 'breathRate')),
      breathPhase: TAU * hash01(seed, 'breathPhase'),
    };
  });
  // A thread bows aside where it would run behind somebody else's face.
  petals.forEach((petal, i) => {
    const others = nodeBoxes.filter((_, k) => k !== i);
    petal.bow = firstWithRoom(BOWS, (bow) => {
      const alone = { ...map, petals: [{ ...petal, bow }], blobs: [] };
      return roomAlong(threadPoints(alone, 0, livePetals(alone, 0, [])), others, alone);
    });
  });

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

  return { ...map, petals, blobs };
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
 * (a short window at large text, a phone on its side), that size with as many of the closest as fit:
 * at least one. Nobody stands under the search bar or the row.
 */
export function firstThatFits<T extends NodeMetrics>(input: Omit<BloomInput, 'node'>, sizes: readonly [T, ...T[]]): { layout: BloomLayout; node: T } {
  const placed = (node: T, maxPetals?: number) => ({ layout: getBloomLayout({ ...input, node, maxPetals }), node });
  const fits = sizes.find((node) => everybodyFits(placed(node).layout, { ...input, node }));
  if (fits) return placed(fits);
  const node = sizes[sizes.length - 1];
  for (let petals = Math.min(MAX_PETALS, input.people.length) - 1; petals > 1; petals--) {
    const fewer = placed(node, petals);
    if (everybodyFits(fewer.layout, { ...input, node })) return fewer;
  }
  return placed(node, 1);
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
