// The picture of an introduction, as plain geometry and times: the two people below, whoever
// introduced them above, and the thread that ran through his hands pulled straight between them.
// No React Native: the tests run in Node, and the 'worklet' functions on the UI thread every frame.
import { hash01, openCurve } from '@/components/network-graph/geometry';

/** Pixels: the two faces 72 (avatar lg) and 72 apart, the introducer's 48 (md) over their middle. */
export const SCENE = { face: 72, by: 48, gap: 72, lift: 12, drop: 84 } as const;

const MIDDLE = SCENE.face + SCENE.gap / 2;
/** The line both faces stand on. */
const GROUND = SCENE.lift + SCENE.by / 2 + SCENE.drop;

export const sceneSize = { width: SCENE.face * 2 + SCENE.gap, height: GROUND + SCENE.face / 2 } as const;
/** Where the two faces start, from the top. */
export const facesTop = GROUND - SCENE.face / 2;

/** The thread ends this far under a face, so no gap shows. */
const TUCK = 8;
/** Points along it: enough that a cut end stays on the curve. */
const POINTS = 25;
/** How far it swings from the straight line, as every thread of the app. */
const SWING = 4;

export type SceneThread = {
  /** Flat points: from the first face up through the introducer's and down to the second. */
  through: number[];
  /** The same points once it is pulled tight between the two. */
  tight: number[];
};

export function sceneThread(seed: string): SceneThread {
  const left = SCENE.face - TUCK;
  const right = SCENE.face + SCENE.gap + TUCK;
  const hands = SCENE.lift + SCENE.by / 2;
  // It leaves each face at its edge, on the way to the hands above.
  const reach = SCENE.face / 2 - TUCK;
  const slope = Math.hypot(MIDDLE - SCENE.face / 2, GROUND - hands);
  const [dx, dy] = [((MIDDLE - SCENE.face / 2) / slope) * reach, ((GROUND - hands) / slope) * reach];
  const foot = [SCENE.face / 2 + dx, GROUND - dy];
  const turn = hash01(seed, 'turn') < 0.5 ? -1 : 1;
  const through: number[] = [];
  const tight: number[] = [];
  for (let i = 0; i < POINTS; i++) {
    const t = i / (POINTS - 1);
    // One and a half waves, still at both ends.
    const wave = turn * SWING * Math.sin(Math.PI * 3 * t) * (0.75 + 0.25 * hash01(seed, 'swing'));
    tight.push(left + (right - left) * t, GROUND + wave);
    const up = t <= 0.5 ? t * 2 : (1 - t) * 2;
    const side = t <= 0.5 ? 1 : -1;
    const x = foot[0] + (MIDDLE - foot[0]) * up;
    const sag = SWING * Math.sin(Math.PI * 2 * up);
    through.push(side === 1 ? x + (sag * dy) / reach : 2 * MIDDLE - x - (sag * dy) / reach, foot[1] + (hands - foot[1]) * up + (sag * dx) / reach);
  }
  return { through, tight };
}

/** The thread `pulled` (0 to 1) of the way to tight, drawn `part` (0 to 1) of its length. '' while there is none. */
export function scenePath({ through, tight }: SceneThread, pulled: number, part: number): string {
  'worklet';
  if (part <= 0) return '';
  const last = through.length / 2 - 1;
  const end = Math.min(1, part) * last;
  const whole = Math.floor(end);
  const pts: number[] = [];
  const at = (i: number) => through[i] + (tight[i] - through[i]) * pulled;
  for (let i = 0; i <= whole; i++) pts.push(at(i * 2), at(i * 2 + 1));
  const rest = end - whole;
  if (rest > 0.01) {
    const i = whole * 2;
    pts.push(at(i) + (at(i + 2) - at(i)) * rest, at(i + 1) + (at(i + 3) - at(i + 1)) * rest);
  }
  return openCurve(pts);
}

/** At this part of the pull the line touches the second face. */
export const TOUCHES = (SCENE.gap + TUCK) / (SCENE.gap + 2 * TUCK);

/** When `easings.emphasized`, cubic-bezier(0.2, 0, 0, 1), has come this far, as a part of its time. */
export function emphasizedTime(part: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const s = (low + high) / 2;
    if (3 * s * s - 2 * s ** 3 < part) low = s;
    else high = s;
  }
  return 0.6 * (1 - low) ** 2 * low + low ** 3;
}

/**
 * The moment in ms from the first frame of the card: it arrives, the dotted thread is drawn through
 * the introducer's hands, a breath, he lets go and it is pulled tight, and at `touches` the two are
 * joined.
 */
export function sceneTimes(durations: { standard: number; progress: number; threadDraw: number }) {
  const dots = durations.standard;
  const pull = dots + durations.progress + durations.standard / 2;
  return { dots, pull, touches: Math.round(pull + emphasizedTime(TOUCHES) * durations.threadDraw) };
}
