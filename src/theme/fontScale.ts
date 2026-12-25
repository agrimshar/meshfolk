// How much larger than drawn the person asked text to be.
import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

/** The browser's font size: 16px unless the person changed it. Smaller than that never shrinks the app's text. */
const DRAWN_ROOT = 16;

function readBrowserScale(): number {
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(root) ? Math.max(1, Math.round((root / DRAWN_ROOT) * 100) / 100) : 1;
}

let browserScale: number | null = null;

/** Browsers send no event for it, so look again when the person comes back from the settings. */
function subscribeBrowser(onChange: () => void) {
  const check = () => {
    const next = readBrowserScale();
    if (next === browserScale) return;
    browserScale = next;
    onChange();
  };
  window.addEventListener('focus', check);
  window.addEventListener('resize', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.removeEventListener('focus', check);
    window.removeEventListener('resize', check);
    document.removeEventListener('visibilitychange', check);
  };
}

const useBrowserScale = () =>
  useSyncExternalStore(
    subscribeBrowser,
    () => (browserScale ??= readBrowserScale()),
    () => 1,
  );

const usePhoneScale = () => useWindowDimensions().fontScale;

/**
 * The person's text size, 1 when it is as drawn. For layout that must change with it, such as
 * a pill that moves under its text from `layout.largeText` on. Text grows by itself.
 */
export const useFontScale: () => number = Platform.OS === 'web' ? useBrowserScale : usePhoneScale;

/** What `theme.type` is multiplied by: only the web needs it (type.ts). */
export const useTypeScale: () => number = Platform.OS === 'web' ? useBrowserScale : () => 1;
