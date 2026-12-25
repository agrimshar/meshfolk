import { Platform, type KeyDownEvent } from 'react-native';

// Web keyboard helpers. Was the last thing the person did a key press (true) or a pointer
// press (false)? That is the browser's :focus-visible rule, for React Native's `focused`
// state. Also: where focus goes on a new screen, into and out of a popup, the popup's Tab wrap,
// and Space.
let keyboard = false;
// Web: the last element outside a popup that had focus. A popup gives focus back to it.
let lastOutside: HTMLElement | null = null;
// Web: the screen in front (useScreenFocus), and what still looks for its title.
let frontScreen: HTMLElement | null = null;
let titleSearch: MutationObserver | null = null;

const POPUP = '[aria-modal="true"]';
const TABBABLE = 'a[href], button, input, select, textarea, [tabindex]';
const TITLE = 'h1, [role="heading"][aria-level="1"]';
/** A title that has not come by then belongs to a screen that failed to load, or has none. */
const TITLE_WAIT_MS = 10_000;

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Alt' && event.key !== 'Meta') keyboard = true;
    },
    true,
  );
  document.addEventListener('pointerdown', () => { keyboard = false; }, true);
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target !== document.body && !target.closest(POPUP)) lastOutside = target;
    },
    true,
  );
}

/** True when a focus ring should show: always on native (focus there comes from a keyboard or switch), on web only after a key press. */
export function isKeyboardFocus(): boolean {
  return Platform.OS !== 'web' || keyboard;
}

/** Web: where focus was before a popup opened (the button that opened it), or null. */
export function lastFocusOutsidePopup(): HTMLElement | null {
  return lastOutside;
}

/** Web: moves focus onto the popup card, unless something inside it has focus already (an autoFocus field). */
export function focusInto(card: HTMLElement | null): void {
  if (card && !card.contains(document.activeElement)) card.focus({ preventScroll: true });
}

/** Web: is the focus on something the person can see? Not when it is on the body, or on what a new screen hides. */
export function hasFocus(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body && isDrawn(active);
}

/**
 * Web: gives the focus back to `target`, where the person left it. False when it is gone or hidden,
 * and for a text field after a tap: that would raise a phone's keyboard for nothing.
 */
export function focusAgain(target: HTMLElement | null): boolean {
  if (!target?.isConnected || !isDrawn(target) || (!keyboard && isTextField(target))) return false;
  target.focus({ preventScroll: true });
  return document.activeElement === target;
}

/** Web: `screen` is in front now. `focusTitle` without a screen means this one. */
export function setFrontScreen(screen: HTMLElement): void {
  frontScreen = screen;
}

/** Web: the screen that `inside` stands in has no title of its own: a page that is not there, a camera that is off. */
export function hasNoTitle(inside: HTMLElement): boolean {
  return !inside.closest('[role="main"], main')?.querySelector(TITLE);
}

/**
 * Web: focus on the title of the screen in front, so a screen reader says where the person is and
 * the next Tab goes to the first control. While the screen still loads, when the title comes,
 * unless the focus went somewhere else in the meantime. Nothing is raised and nothing scrolls.
 */
export function focusTitle(): void {
  titleSearch?.disconnect();
  titleSearch = null;
  const screen = frontScreen;
  if (!screen?.isConnected) return;
  const find = () => {
    const title = Array.from(screen.querySelectorAll<HTMLElement>(TITLE)).find(isDrawn);
    if (!title) return false;
    if (!title.hasAttribute('tabindex')) title.tabIndex = -1;
    title.focus({ preventScroll: true });
    return true;
  };
  if (find()) return;
  const search = new MutationObserver(() => {
    if (screen !== frontScreen || hasFocus() || find()) search.disconnect();
  });
  search.observe(screen, { childList: true, subtree: true });
  setTimeout(() => search.disconnect(), TITLE_WAIT_MS);
  titleSearch = search;
}

/**
 * Web, after a popup closed: something on screen has focus already (the next screen's autoFocus
 * field): leave it. The opener is still there: back to it. It is gone (the action ended what it was
 * for) or hidden (the popup moved to another screen): the title of the screen in front.
 */
export function restoreFocusAfterPopup(opener: HTMLElement | null): void {
  if (typeof document === 'undefined' || hasFocus() || focusAgain(opener)) return;
  focusTitle();
}

/**
 * Web, Tab or Shift+Tab in a popup card: from the last control to the first, and back.
 * True when it moved focus (the caller then cancels the key). react-native-web's own wrap
 * lands on the invisible scrim, so focus never leaves the card.
 */
export function wrapTab(card: HTMLElement, back: boolean): boolean {
  const items = Array.from(card.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && isDrawn(el),
  );
  if (items.length === 0) {
    card.focus({ preventScroll: true });
    return true;
  }
  const active = document.activeElement;
  const first = items[0];
  const last = items[items.length - 1];
  if (back && (active === first || active === card)) {
    last.focus();
    return true;
  }
  if (!back && active === last) {
    first.focus();
    return true;
  }
  return false;
}

/**
 * Web, as `onKeyDown`: Space presses a pressable whose role is not button (tab, radio,
 * checkbox). react-native-web takes only Enter for those roles.
 */
export function clickOnSpace(e: KeyDownEvent): void {
  const key = e.nativeEvent as unknown as KeyboardEvent;
  if (key.key !== ' ' || key.repeat) return;
  e.preventDefault();
  (e.currentTarget as unknown as HTMLElement).click();
}

/** Web: Enter presses a control with role link. react-native-web leaves that to the browser, which does it for <a> only. */
export function clickOnEnter(e: KeyDownEvent): void {
  if ((e.nativeEvent as unknown as KeyboardEvent).key !== 'Enter') return;
  e.preventDefault();
  (e.currentTarget as unknown as HTMLElement).click();
}

function isDrawn(el: HTMLElement): boolean {
  return el.getClientRects().length > 0;
}

function isTextField(el: HTMLElement): boolean {
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}
