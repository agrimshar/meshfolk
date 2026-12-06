import { useCallback, useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { Platform, type ScrollViewInstance } from 'react-native';

import { subscribeWebKeyboard, webKeyboardOverlap } from '@/lib/webKeyboard';

/**
 * Web only: how many px at the bottom of the window the on-screen keyboard and Safari's
 * bars cover while a text field has focus (src/lib/webKeyboard.ts). 0 on native, with no
 * keyboard, with a hardware keyboard, on Chrome for Android (its page shrinks by itself)
 * and while pinch-zoomed.
 *
 * The page itself is already that much shorter (followWebKeyboard in src/theme/web.ts), so
 * a screen needs nothing. Users: Popup (fixed to the window, it pads its scroll area by this
 * much) and TabBar (hidden while it is above 0).
 */
export function useWebKeyboardInset(): number {
  return useSyncExternalStore(subscribeWebKeyboard, webKeyboardOverlap, serverOverlap);
}

function serverOverlap(): number {
  return 0;
}

/**
 * Web only: each time the on-screen keyboard comes up or changes height while a field
 * inside this ScrollView has focus, scroll it to its end, then bring the field back into
 * view if that hid it. So a form shows its button under the field when both fit (Email
 * sign-in, a popup); the field always shows. Nothing on native (see useKeyboardScrollToEnd).
 *
 * Returns the same step for the ScrollView's onContentSizeChange: while the keyboard is up,
 * a form that grows under the field (the Ask popup's draft, a field that wraps to a new
 * line) keeps its button in view. It does nothing when no keyboard is up.
 */
export function useWebKeyboardScrollToEnd(ref: RefObject<ScrollViewInstance | null>): () => void {
  const frame = useRef(0);
  const keepEnd = useCallback(() => {
    if (Platform.OS !== 'web' || webKeyboardOverlap() === 0) return;
    cancelAnimationFrame(frame.current);
    // Next frame: the page has its new height, so the end is where the keyboard begins.
    frame.current = requestAnimationFrame(() => {
      const node: unknown = ref.current?.getScrollableNode();
      const field = document.activeElement;
      if (!(node instanceof HTMLElement) || !(field instanceof HTMLElement) || !node.contains(field)) return;
      ref.current?.scrollToEnd({ animated: false });
      field.scrollIntoView({ block: 'nearest' });
    });
  }, [ref]);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const pending = frame;
    let last = webKeyboardOverlap();
    const unsubscribe = subscribeWebKeyboard(() => {
      const overlap = webKeyboardOverlap();
      const grew = overlap > 0 && overlap !== last;
      last = overlap;
      if (grew) keepEnd();
    });
    return () => {
      cancelAnimationFrame(pending.current);
      unsubscribe();
    };
  }, [keepEnd]);
  return keepEnd;
}
