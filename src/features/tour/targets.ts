// What the tour points at. A screen gives a view to the tour with one ref:
//
//   const scanRef = useTourTarget('meetScan');
//   <View ref={scanRef} collapsable={false}>...</View>
//
// The view must be a plain View (or a Pressable) with collapsable={false}, so Android keeps
// it as a native view that measureInWindow can measure. A tab hidden by React Activity
// detaches its refs and effects: its targets leave the registry until it shows again.
import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, type ScrollViewInstance, type View } from 'react-native';

import { DRAWN_OUTSIDE, grow, type Rect } from './model';
import type { TourTargetId } from './steps';

type ViewRef = ComponentRef<typeof View>;
type ScrollRef = ScrollViewInstance;

const targets = new Map<TourTargetId, RefObject<ViewRef | null>>();
const scrollers = new Map<'meet', RefObject<ScrollRef | null>>();

/** A ref for the view the tour points at as `id`. */
export function useTourTarget(id: TourTargetId): RefObject<ViewRef | null> {
  const ref = useRef<ViewRef>(null);
  useEffect(() => {
    targets.set(id, ref);
    return () => {
      if (targets.get(id) === ref) targets.delete(id);
    };
  }, [id]);
  return ref;
}

/** A ref for the scroll view that holds the targets of a scrolling screen (Meet). */
export function useTourScroller(id: 'meet'): RefObject<ScrollRef | null> {
  const ref = useRef<ScrollRef>(null);
  useEffect(() => {
    scrollers.set(id, ref);
    return () => {
      if (scrollers.get(id) === ref) scrollers.delete(id);
    };
  }, [id]);
  return ref;
}

type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };

/** Window rectangle of a view, or null when it is not drawn (unmounted, a hidden tab, no size). */
export function measureView(node: Measurable | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node || typeof node.measureInWindow !== 'function') {
      resolve(null);
      return;
    }
    let done = false;
    // A view removed while measuring never calls back on some platforms.
    const timer = setTimeout(() => {
      if (!done) resolve(null);
    }, 500);
    node.measureInWindow((x, y, width, height) => {
      done = true;
      clearTimeout(timer);
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
    });
  });
}

/** The first of `ids` that is registered and drawn: the box it draws in the window (its view plus DRAWN_OUTSIDE). */
export async function measureTarget(ids: readonly TourTargetId[]): Promise<Rect | null> {
  for (const id of ids) {
    const rect = await measureView(targets.get(id)?.current as Measurable | null | undefined);
    if (rect) return grow(rect, DRAWN_OUTSIDE[id]);
  }
  return null;
}

/** Is the first of `ids` on screen? Asks nothing of the platform while none is mounted. */
export async function targetDrawn(ids: readonly TourTargetId[]): Promise<boolean> {
  return ids.some((id) => targets.get(id)?.current) && (await measureTarget(ids)) !== null;
}

/** Scroll position of a registered scroller: where it is, how far it can go, and its visible box. */
async function scrollState(id: 'meet'): Promise<{ node: ScrollRef; offset: number; max: number; box: Rect } | null> {
  const node = scrollers.get(id)?.current;
  if (!node) return null;
  const box = await measureView(node as unknown as Measurable);
  if (!box) return null;
  if (Platform.OS === 'web') {
    const el = (node as unknown as { getScrollableNode: () => HTMLElement | null }).getScrollableNode();
    if (!el) return null;
    return { node, offset: el.scrollTop, max: Math.max(0, el.scrollHeight - el.clientHeight), box };
  }
  const inner = await measureView(
    (node as unknown as { getInnerViewRef: () => Measurable | null }).getInnerViewRef() as Measurable | null,
  );
  if (!inner) return null;
  return { node, offset: box.y - inner.y, max: Math.max(0, inner.height - box.height), box };
}

/** A registered scroller: its visible box in the window, where it is, and how far it can go. */
export async function scrollerState(id: 'meet'): Promise<{ box: Rect; offset: number; max: number } | null> {
  const state = await scrollState(id);
  return state ? { box: state.box, offset: state.offset, max: state.max } : null;
}

/** Scroll a registered scroller by `delta` (positive: content up), kept in its range, at once. True when it moved. */
export async function scrollBy(id: 'meet', delta: number): Promise<boolean> {
  const state = await scrollState(id);
  if (!state) return false;
  const y = Math.min(Math.max(state.offset + delta, 0), state.max);
  if (Math.abs(y - state.offset) < 1) return false;
  state.node.scrollTo({ y, animated: false });
  return true;
}

// The cut-out of a step whose target takes the tap (`pass`), in window coordinates. The
// overlay sets it; TourStage (native) and the overlay's click listener (web) read it.
let passHole: Rect | null = null;

export function setPassHole(rect: Rect | null): void {
  passHole = rect;
}

export function getPassHole(): Rect | null {
  return passHole;
}
