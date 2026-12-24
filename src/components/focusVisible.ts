import { Platform, type KeyDownEvent } from 'react-native';

// Web keyboard helpers. Was the last thing the person did a key press (true) or a pointer
// press (false)? That is the browser's :focus-visible rule, for React Native's `focused`
// state. Also: where focus goes into and out of a popup, the popup's Tab wrap, and Space.
let keyboard = false;
// Web: the last element outside a popup that had focus. A popup gives focus back to it.
let lastOutside: HTMLElement | null = null;

const POPUP = '[aria-modal="true"]';
const TABBABLE = 'a[href], button, input, select, textarea, [tabindex]';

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

/**
 * Web, after a popup closed:
 * - something on screen has focus already (the next screen's autoFocus field): leave it;
 * - the opener is still drawn: focus it, unless the person used a pointer and it is a
 *   text field (that would raise a phone's keyboard for nothing);
 * - the opener is gone or hidden (the popup moved to another screen): after a key press,
 *   focus the app root, so the next Tab starts at the top of the new screen. Without
 *   this, WebKit's Tab stays on the page body.
 */
export function restoreFocusAfterPopup(opener: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body && isDrawn(active)) return;
  if (opener && opener.isConnected && isDrawn(opener) && (keyboard || !isTextField(opener))) {
    opener.focus({ preventScroll: true });
    if (document.activeElement === opener) return;
  }
  if (!keyboard) return;
  const root = document.getElementById('root');
  if (!root) return;
  root.tabIndex = -1;
  root.focus({ preventScroll: true });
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
