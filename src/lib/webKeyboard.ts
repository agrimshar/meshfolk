// The on-screen keyboard over a web page. Pure: webKeyboard.test.ts runs it in Node.
//
// iOS Safari keeps the layout viewport (document.documentElement.clientHeight, the page's
// 100dvh) when the keyboard opens: only the visual viewport gets shorter. On iOS 26 the
// visual viewport ends above Safari's own bars too (the form bar with its arrows and the
// floating address pill), so visualViewport.height is exactly what the person can see.
// Safari then scrolls the page to show the field, which pushes the top (a chat header) out
// of view; window.innerHeight follows that scroll on iOS 26, so it is not used here.
// src/theme/web.ts (followWebKeyboard) makes the page as tall as the visual viewport and
// undoes Safari's scroll, as Chrome on Android does by itself with
// interactive-widget=resizes-content (there the two heights agree and this gives 0).

/** Less than this is a browser bar that shows or hides, not a keyboard. */
export const MIN_KEYBOARD_PX = 120;

export type ViewportReading = {
  /** A text field has focus (input, textarea, contenteditable), in a popup or not. */
  editing: boolean;
  /** document.documentElement.clientHeight: the layout viewport, what 100dvh is. */
  layoutHeight: number;
  /** visualViewport.height: what is left above the keyboard and Safari's bars. */
  viewportHeight: number;
  /** visualViewport.scale (pinch zoom) */
  scale: number;
};

/**
 * How many px at the bottom of the layout viewport the keyboard and Safari's bars cover;
 * 0 when none, while pinch-zoomed, and when no text field has focus.
 */
export function keyboardOverlap(v: ViewportReading): number {
  if (!v.editing || Math.abs(v.scale - 1) > 0.01) return 0;
  const overlap = Math.round(v.layoutHeight - v.viewportHeight);
  return overlap >= MIN_KEYBOARD_PX ? overlap : 0;
}

export type PageFit = {
  /** keyboardOverlap: px of the layout viewport under the keyboard and Safari's bars. */
  overlap: number;
  /**
   * The height for <html> and <body>: the visual viewport while the keyboard is up, so the
   * app lays out in what the person sees; '' otherwise (the stylesheet's 100dvh).
   */
  height: string;
  /** Undo Safari's scroll: the page must start at the top of what the person sees. */
  scrollToTop: boolean;
};

/** What followWebKeyboard does to the page for this reading. */
export function pageFit(v: ViewportReading & { scrollX: number; scrollY: number }): PageFit {
  const overlap = keyboardOverlap(v);
  return {
    overlap,
    height: overlap > 0 ? `${Math.round(v.layoutHeight) - overlap}px` : '',
    scrollToTop: overlap > 0 && (v.scrollX !== 0 || v.scrollY !== 0),
  };
}

/** What has focus: a text field, another control (a button, the popup card), or nothing (the body). */
export type FocusKind = 'text' | 'control' | 'none';

/**
 * Is the person still at the keyboard? Yes while a text field has focus. Also while the
 * page is already fitted and focus moved from the field to a control: a tap on Send, Save or
 * Continue moves focus first and clicks after, so the page must not move under the finger
 * (measured: Send then missed its click). That ends when the keyboard goes down or focus
 * falls to the body (Safari's Done, a tap beside the field).
 */
export function stillEditing(focus: FocusKind, fitted: boolean): boolean {
  return focus === 'text' || (fitted && focus === 'control');
}

/** Elements that raise an on-screen keyboard when they have focus. */
export function isTextEntry(el: { tagName: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true;
}

// The current overlap, for React (useWebKeyboardInset). followWebKeyboard publishes it.
let current = 0;
const listeners = new Set<() => void>();

/** The overlap followWebKeyboard measured last; 0 on native and with no keyboard. */
export function webKeyboardOverlap(): number {
  return current;
}

/** Called on every change of webKeyboardOverlap(). Returns the unsubscribe function. */
export function subscribeWebKeyboard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** followWebKeyboard only. Listeners hear a change, never the same value twice. */
export function publishWebKeyboard(overlap: number): void {
  if (overlap === current) return;
  current = overlap;
  for (const listener of [...listeners]) listener();
}
