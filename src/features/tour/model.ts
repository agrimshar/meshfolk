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
  networkProfile: 0,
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
 * No target drawn this long after the step's tab is on screen (an empty network has no
 * search bar or All people): centre the card. Until then the last cut-out stays, so a tab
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

export type CardPlace = { top: number; side: 'below' | 'above' | 'centre' | 'overlap' };

/**
 * Where the card goes, top edge. Below the cut-out if it fits, else above it, else (a
 * card taller than both spaces) on the side with more room, kept on screen. No cut-out:
 * centred. `area` is where the card may sit: the screen less the safe insets and a margin.
 * The card may cover the tab bar (the scrim covers it too), and then covers it whole: a card that
 * would reach over `area.tabBar`, where the bar starts, goes down to the end of the area.
 */
export function placeCard(
  hole: Rect | null,
  cardHeight: number,
  area: { top: number; bottom: number; tabBar?: number },
  gap = CARD_GAP,
): CardPlace {
  const clamp = (top: number) => Math.min(Math.max(top, area.top), Math.max(area.top, area.bottom - cardHeight));
  if (!hole) return { top: clamp((area.top + area.bottom - cardHeight) / 2), side: 'centre' };
  const below = hole.y + hole.height + gap;
  if (below + cardHeight <= area.bottom) {
    const overBar = area.tabBar !== undefined && below + cardHeight > area.tabBar;
    return { top: overBar ? area.bottom - cardHeight : below, side: 'below' };
  }
  const above = hole.y - gap - cardHeight;
  if (above >= area.top) return { top: above, side: 'above' };
  const roomBelow = area.bottom - (hole.y + hole.height);
  const roomAbove = hole.y - area.top;
  return { top: clamp(roomBelow >= roomAbove ? below : above), side: 'overlap' };
}

/**
 * How far to scroll a scrolling screen (Meet) so the cut-out is whole inside `view` (the
 * scroll view's visible part above the tab bar) and the card fits next to it: positive
 * moves the content up, within `range` (what the scroll view can still move: -offset to
 * max - offset). 0 when it fits already. Tries the card below the cut-out, then above it,
 * each with the least scrolling; when neither fits in range, scrolls as for below.
 */
export function revealDelta(
  hole: Rect,
  cardHeight: number,
  area: { top: number; bottom: number },
  view: { top: number; bottom: number },
  range: { min: number; max: number } = { min: -Infinity, max: Infinity },
  gap = CARD_GAP,
): number {
  const fitsAt = (top: number) =>
    top >= view.top &&
    top + hole.height <= view.bottom &&
    placeCard({ ...hole, y: top }, cardHeight, area, gap).side !== 'overlap';
  if (fitsAt(hole.y)) return 0;
  // The top nearest to where the cut-out is now, from lo to hi (lo wins: never above the view).
  const nearest = (lo: number, hi: number) => Math.max(Math.min(hole.y, hi), lo);
  const inRange = (delta: number) => Math.min(Math.max(delta, range.min), range.max);
  const below = nearest(view.top, Math.min(area.bottom - cardHeight - gap, view.bottom) - hole.height);
  const above = nearest(area.top + cardHeight + gap, view.bottom - hole.height);
  for (const top of [below, above]) {
    const delta = inRange(Math.round(hole.y - top));
    if (fitsAt(hole.y - delta)) return delta;
  }
  return inRange(Math.round(hole.y - below));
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
 * Web keys while the tour shows (handoff F17): Enter Next, Escape Skip tour, Left Back,
 * Right Next. `onControl`: focus is on a button in the card, so Enter presses that button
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
