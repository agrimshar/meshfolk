// Accessibility settings the design reacts to.
// - Reduce Motion: every move becomes a 120ms fade (use durations.reduced).
// - Reduce Transparency: glass falls back to a flat surface.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export { useReducedMotion } from 'react-native-reanimated';

const transparencyQuery = '(prefers-reduced-transparency: reduce)';
const canMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

function subscribeWeb(onChange: () => void) {
  if (!canMatchMedia()) return () => {};
  const mq = window.matchMedia(transparencyQuery);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/** True when the person asked for less transparency (iOS setting, or the web media query). */
export function useReduceTransparency(): boolean {
  const web = useSyncExternalStore(
    subscribeWeb,
    () => canMatchMedia() && window.matchMedia(transparencyQuery).matches,
    () => false,
  );
  const [ios, setIos] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setIos);
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setIos);
    return () => sub.remove();
  }, []);
  return Platform.OS === 'web' ? web : ios;
}
