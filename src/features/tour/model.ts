// Where the guided tour's card and cut-out go, the cut-out's shape, and its keys. Pure:
// model.test.ts. The steps and when they show: steps.ts.
import type { KeyLike } from '@/lib/keys';
import { isComposingKey } from '@/lib/keys';

import type { TourTargetId } from './steps';

export type Rect = { x: number; y: number; width: number; height: number };

/** Space around the target inside the cut-out (handoff F17: 8px padding). */
export const HOLE_PAD = 8;

/**
 * How far each target draws outside the view the tour measures. measureInWindow (and
 * getBoundingClientRect on the web) give the layout box, without a box-shadow ring around
 * it: You in the bloom wear the glow ring (it shows 24px outside the face, DRAWN in
 * src/components/network-graph/GlowRing.tsx: change both together),
 * and glass a 1px ring (theme.glass.ring). The cut-out is the drawn box plus HOLE_PAD.
 */
export const DRAWN_OUTSIDE: Record<TourTargetId, number> = {
  meetCode: 0,
  meetScan: 0,
  networkMe: 24,
  networkSearch: 1,
  inboxSegments: 0,
  inboxRequest: 0,
  networkAllPeople: 1,
};

/** `rect` grown by `by` on every side. */
export function grow(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, width: rect.width + 2 * by, height: rect.height + 2 * by };
}

/** Between the cut-out and the card. */
export const CARD_GAP = 12;
/**
 * No target drawn this long after the step's tab is on screen (a replay that did not know yet that
 * nobody is met: no search bar, no All people): centre the card. Until then the last cut-out stays, so a tab
 * switch glides once instead of through the centre.
 */
export const NO_TARGET_AFTER_MS = 400;
/** How often the tour measures again while it shows (resize, rotation, keyboard, scroll, late mounts). */
export const MEASURE_EVERY_MS = 120;
/** A finger that moves farther than this is a scroll, not a tap on the target. */
export const TAP_SLOP = 10;

/**
 * The cut-out: the target plus `pad` on every side, cut to the band where a cut-out may be
 * (`top` to `bottom`: never over the tab bar, which would let a tap through to it).
 * null when nothing of the target is left in that band.
 */
export function holeFor(target: Rect, pad: number, band: { top: number; bottom: number }): Rect | null {
  const top = Math.max(target.y - pad, band.top);
  const bottom = Math.min(target.y + target.height + pad, band.bottom);
  if (bottom - top < 1 || target.width <= 0) return null;
  return { x: target.x - pad, y: top, width: target.width + 2 * pad, height: bottom - top };
}

/** A card beside its cut-out is at least this wide, and at most as wide as on a phone. */
export const BESIDE_LEAST = 260;
const BESIDE_MOST = 358;

/** How tall the card is: with all its words, and the least that shows its title and its buttons. */
export type CardHeight = { all: number; least: number };

/**
 * Where a card may be: the screen less the safe insets and a margin. `tabBar`: where the bar starts.
 * `left` and `right`: how far a card beside the cut-out may reach (on the web the window is wider
 * than the phone column). Left out: never beside.
 */
export type CardArea = { top: number; bottom: number; tabBar?: number; left?: number; right?: number };

export type CardPlace = {
  top: number;
  side: 'below' | 'above' | 'beside' | 'centre' | 'overlap';
  /** Beside only: its left edge and its width. Anywhere else the card has the width of the column. */
  left?: number;
  width?: number;
  /** The card is taller than its room: it gets this height, and its words scroll. */
  height?: number;
};

/**
 * Where the card goes. Below the cut-out if it fits, else above it, else beside it (a phone on its
 * side in a browser). Else (large text) on the side with more room, only as tall as that room, so
 * what it points at stays in view. Where not even its title and its buttons fit, it covers as
 * little as it can. No cut-out: centred.
 * The card may cover the tab bar (the scrim covers it too), and then covers it whole: a card that
 * would reach over `area.tabBar` goes down to the end of the area.
 */
export function placeCard(hole: Rect | null, card: CardHeight, area: CardArea, gap = CARD_GAP): CardPlace {
  const most = area.bottom - area.top;
  const cut = card.all > most ? { height: most } : {};
  const height = Math.min(card.all, most);
  const middle = (y: number) => Math.min(Math.max(y - height / 2, area.top), area.bottom - height);
  if (!hole) return { top: middle((area.top + area.bottom) / 2), side: 'centre', ...cut };
  const below = hole.y + hole.height + gap;
  if (below + card.all <= area.bottom) {
    const overBar = area.tabBar !== undefined && below + card.all > area.tabBar;
    return { top: overBar ? area.bottom - card.all : below, side: 'below' };
  }
  const above = hole.y - gap - card.all;
  if (above >= area.top) return { top: above, side: 'above' };

  const toRight = (area.right ?? -Infinity) - (hole.x + hole.width + gap);
  const toLeft = hole.x - gap - (area.left ?? Infinity);
  const width = Math.min(Math.max(toRight, toLeft), BESIDE_MOST);
  if (width >= BESIDE_LEAST) {
    const left = toRight >= toLeft ? hole.x + hole.width + gap : hole.x - gap - width;
    return { top: middle(hole.y + hole.height / 2), side: 'beside', left, width, ...cut };
  }

  const roomBelow = area.bottom - below;
  const roomAbove = hole.y - gap - area.top;
  const room = Math.min(Math.max(roomBelow, roomAbove, card.least), height);
  return {
    top: roomBelow >= roomAbove ? area.bottom - room : area.top,
    side: room > Math.max(roomBelow, roomAbove) ? 'overlap' : roomBelow >= roomAbove ? 'below' : 'above',
    height: room,
  };
}

/** The room a card gets at that place: all it needs, or less. */
const shown = (place: CardPlace, card: CardHeight) => (place.side === 'overlap' ? 0 : (place.height ?? card.all));

/**
 * How far to scroll a scrolling screen (Meet) so the cut-out is whole inside `view` (the
 * scroll view's visible part above the tab bar) and the card fits next to it: positive
 * moves the content up, within `range` (what the scroll view can still move: -offset to
 * max - offset). 0 when it fits already. Tries the card below the cut-out, then above it,
 * each with the least scrolling. When neither fits in range, the cut-out goes to the end of the
 * view that leaves the card the most room.
 */
export function revealDelta(
  hole: Rect,
  card: CardHeight,
  area: CardArea,
  view: { top: number; bottom: number },
  range: { min: number; max: number } = { min: -Infinity, max: Infinity },
  gap = CARD_GAP,
): number {
  const inView = (top: number) => top >= view.top && top + hole.height <= view.bottom;
  const at = (delta: number) => placeCard({ ...hole, y: hole.y - delta }, card, area, gap);
  const fits = (delta: number) => inView(hole.y - delta) && at(delta).side !== 'overlap' && at(delta).height === undefined;
  if (fits(0)) return 0;
  // The top nearest to where the cut-out is now, from lo to hi (lo wins: never above the view).
  const nearest = (lo: number, hi: number) => Math.max(Math.min(hole.y, hi), lo);
  const to = (top: number) => Math.min(Math.max(Math.round(hole.y - top), range.min), range.max);
  const below = nearest(view.top, Math.min(area.bottom - card.all - gap, view.bottom) - hole.height);
  const above = nearest(area.top + card.all + gap, view.bottom - hole.height);
  for (const top of [below, above]) if (fits(to(top))) return to(top);
  // As it is first: nothing moves for no gain.
  const ends = [0, to(view.top), to(view.bottom - hole.height)].filter((d) => d === 0 || inView(hole.y - d));
  const best = ends.reduce((a, b) => (shown(at(b), card) > shown(at(a), card) ? b : a));
  return best === 0 && !inView(hole.y) ? to(view.top) : best;
}

/** True when (x, y) is inside `rect`. */
export function inside(rect: Rect | null, x: number, y: number): boolean {
  return rect !== null && x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/**
 * The scrim with its cut-out, as one SVG path (fill-rule evenodd): the whole `width` by
 * `height` box, then a rounded rectangle. A cut-out of no size draws the plain scrim.
 * A worklet: the cut-out glides on the UI thread.
 */
export function scrimPath(width: number, height: number, x: number, y: number, w: number, h: number, radius: number): string {
  'worklet';
  const box = `M0 0H${width}V${height}H0Z`;
  if (w <= 0 || h <= 0) return box;
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  return (
    `${box}M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
    `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}` +
    `A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  );
}

export type TourKeyAction = 'next' | 'back' | 'skip' | 'block' | null;

/**
 * Web keys while the tour shows (handoff F17): Enter Next, Escape Skip tour (Done on the last
 * step), Left Back, Right Next. `onControl`: focus is on a button in the card, so Enter presses that button
 * and the tour does nothing more. `/` and Cmd+K or Ctrl+K would open Network's search under
 * the scrim: blocked. Anything with a modifier, a repeat, or an IME composing: nothing.
 */
export function tourKeyAction(
  e: KeyLike & { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; repeat?: boolean },
  onControl: boolean,
): TourKeyAction {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') return 'block';
  if (e.altKey || e.ctrlKey || e.metaKey || isComposingKey(e)) return null;
  if (e.key === '/') return 'block';
  if (e.repeat) return null;
  if (e.key === 'Escape') return 'skip';
  if (e.key === 'ArrowRight') return 'next';
  if (e.key === 'ArrowLeft') return 'back';
  if (e.key === 'Enter' && !e.shiftKey && !onControl) return 'next';
  return null;
}
