// A new person takes a place on the map (NetworkGraph). Everybody makes room, a thread runs from You
// to the empty place, and the face lands at its end. One clock, in ms, runs through all of it: every
// function here says what a part of the picture looks like at that moment. Pure, and worklets.
import { angleDiff, type BloomLayout, type PetalSpec } from './geometry';

/** The id of the empty place, where the first person will be. */
export const PLACE = 'place';

/** This many land one after the other. More than that at once, and the rest simply appear. */
export const AT_ONCE = 3;

export type ArrivalTimes = {
  /** Everybody goes to their new place. */
  glide: number;
  /** The first thread starts, where somebody has to move first and where nobody has to. */
  lead: { moves: number; still: number };
  /** A thread draws itself, and the next one starts this much later. */
  draw: number;
  stagger: number;
  /** The face springs to its size; its name fades in; the thread takes the ink of the others. */
  pop: number;
  name: number;
  settle: number;
  /** With Reduce Motion: a fade of this length, and nothing moves. */
  reduced: number;
};

export type Glide = {
  /** Who comes, as one word: a clock that runs for somebody else counts as not started. */
  key: string;
  still: boolean;
  /** Where each person was: round You, and further out, than now, how big, and how they moved. Null: was not there. */
  from: ({ turn: number; further: number; size: number; was: PetalSpec } | null)[];
  /** Where You were, from where you are now. */
  heart: [number, number];
  /** Where each soft shape was, from where it is now, and how big. */
  blobs: { x: number; y: number; size: number }[];
  /** For each person: who it is, and -1, or the how-manieth to land. */
  ids: string[];
  landing: number[];
  /** Their thread hangs there already, as on a map with nobody. */
  hangs: boolean;
  /** When the first thread starts. */
  start: number;
  times: ArrivalTimes;
};

type Fit = { layout: BloomLayout; node: { avatar: number } };

/** What changes on the way from the map `before` to the map `after`, on which `ids` are new. */
export function glideBetween(before: Fit | null, after: Fit, ids: readonly string[], times: ArrivalTimes, still: boolean): Glide {
  const { petals, cx, cy, lift } = after.layout;
  const old = still ? undefined : before?.layout;
  const size = before ? before.node.avatar / after.node.avatar : 1;
  const place = old?.petals.find((p) => p.id === PLACE);
  const where = (petal: PetalSpec, was: PetalSpec) => {
    // The middle of the face stays where it was: the words under it may be more or fewer now.
    const x = Math.cos(was.angle) * was.length;
    const y = Math.sin(was.angle) * was.length - (old?.lift ?? 0) + lift * size;
    return { turn: angleDiff(petal.angle, Math.atan2(y, x)), further: Math.hypot(x, y) - petal.length, size, was };
  };
  const lands = ids.filter((id) => petals.some((p) => p.id === id));
  const landing = petals.map((p) => lands.indexOf(p.id));
  const from = petals.map((petal, i) => {
    if (landing[i] === 0 && place) return { ...where(petal, place), size: 1 };
    const was = landing[i] < 0 ? old?.petals.find((p) => p.id === petal.id) : undefined;
    return was ? where(petal, was) : null;
  });
  const heart: [number, number] = old ? [old.cx - cx, old.cy - cy] : [0, 0];
  const blobs = after.layout.blobs.map((b) => {
    const was = old?.blobs.find((o) => o.kind === b.kind);
    if (!was) return { x: 0, y: 0, size: 1 };
    return { x: was.left - b.left + (was.width - b.width) / 2, y: was.top - b.top + (was.height - b.height) / 2, size: was.width / b.width };
  });
  const moves = Math.hypot(...heart) > 1 || from.some((f) => f !== null && Math.hypot(f.turn * 100, f.further) > 1);
  const start = still ? 0 : moves ? times.lead.moves : times.lead.still;
  return { key: ids.join(' '), still, from, heart, blobs, ids: petals.map((p) => p.id), landing, hangs: place !== undefined, start, times };
}

const part = (t: number, from: number, length: number) => {
  'worklet';
  return Math.min(1, Math.max(0, (t - from) / Math.max(1, length)));
};
const easeOut = (x: number) => {
  'worklet';
  return 1 - (1 - x) * (1 - x) * (1 - x);
};
const easeInOut = (x: number) => {
  'worklet';
  return x * x * (3 - 2 * x);
};

/** How much of the way to the new places is done. */
export function glidedAt(g: Glide | undefined, t: number): number {
  'worklet';
  return g ? easeOut(part(t, 0, g.times.glide)) : 1;
}

/** When the `order`th of them lands. */
export function landsAt(g: Glide, order: number): number {
  'worklet';
  if (g.still) return 0;
  const nth = Math.min(order, AT_ONCE - 1) * g.times.stagger;
  return (g.hangs ? Math.max(g.start, g.times.glide) : g.start + g.times.draw) + nth;
}

/** Everybody is there: the words, and the one light haptic. */
export const landedAt = (g: Glide) => landsAt(g, Math.max(0, ...g.landing)) + (g.still ? g.times.reduced : 0);

/** The end of it. */
export const endsAt = (g: Glide) => landedAt(g) + Math.max(g.times.pop, g.times.settle, g.times.name);

/** How far the thread to a newcomer is drawn, 0 to 1, and how much of its own ink it still has. */
export function looseThread(g: Glide, order: number, t: number): { part: number; ink: number } {
  'worklet';
  if (g.still || order < 0 || order >= AT_ONCE) return { part: 0, ink: 0 };
  return {
    part: g.hangs ? 1 : easeInOut(part(t, g.start + order * g.times.stagger, g.times.draw)),
    ink: 1 - part(t, landsAt(g, order), g.times.settle),
  };
}

/** Is the usual thread to this person there? It takes over from the loose one as the face lands. */
export function isTied(g: Glide | undefined, p: number, t: number): boolean {
  'worklet';
  return !g || g.landing[p] < 0 || t >= landsAt(g, g.landing[p]);
}

/** The dashed circle, until the face covers it. */
export function placeAt(g: Glide, order: number, t: number): number {
  'worklet';
  if (g.still || order < 0 || order >= AT_ONCE) return 0;
  const comes = g.hangs ? 1 : part(t, 0, g.times.name);
  return comes * (1 - part(t, landsAt(g, order), g.times.name));
}

/** A face and its name. One that was there already keeps its size on the way (a map with more people has smaller faces). */
export function faceAt(g: Glide | undefined, p: number, t: number): { opacity: number; scale: number; name: number } {
  'worklet';
  if (!g) return { opacity: 1, scale: 1, name: 1 };
  const order = g.landing[p];
  if (order < 0) {
    const from = g.from[p];
    return { opacity: 1, scale: 1 + ((from ? from.size : 1) - 1) * (1 - glidedAt(g, t)), name: 1 };
  }
  const lands = landsAt(g, order);
  if (g.still || order >= AT_ONCE) {
    const seen = part(t, lands, g.still ? g.times.reduced : g.times.name);
    return { opacity: seen, scale: 1, name: 1 };
  }
  // springs.popupPop, as a function of time: 0.6 to 1, about 8% over it once.
  const since = Math.max(0, t - lands) / g.times.pop;
  const swing = Math.exp(-3.9 * since) * (Math.cos(4.95 * since) + 0.79 * Math.sin(4.95 * since));
  return {
    opacity: part(t, lands, 80),
    scale: 1 - 0.4 * (since >= 1 ? 0 : swing),
    name: part(t, lands + 80, g.times.name),
  };
}
