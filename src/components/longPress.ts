import { Platform } from 'react-native';

/**
 * Web: call when a long press opened something. The finger is still down, and some browsers
 * end the touch with a click on whatever is under it by then, which would press a control of
 * the popup that has just opened. This drops that one click. Elsewhere it does nothing.
 */
export function ignoreReleaseClick(): void {
  if (Platform.OS !== 'web') return;
  const drop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const released = () => {
    document.removeEventListener('pointerup', released, true);
    document.removeEventListener('pointercancel', released, true);
    // The click follows the release at once.
    setTimeout(() => document.removeEventListener('click', drop, true), 100);
  };
  document.addEventListener('click', drop, true);
  document.addEventListener('pointerup', released, true);
  document.addEventListener('pointercancel', released, true);
}

/** Web on a phone or tablet: a long press is ours, so it must not also select the text. */
export function isTouchFirst(): boolean {
  return Platform.OS === 'web' && window.matchMedia('(pointer: coarse)').matches;
}
