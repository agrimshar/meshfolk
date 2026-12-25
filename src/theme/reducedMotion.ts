// Reduce Motion, live: a change in the phone's or the browser's settings shows at once.
// Reanimated's own hook answers with the value the app started with.
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion as useReducedMotionAtStart } from 'react-native-reanimated';

/** null until the system has answered. */
let live: boolean | null = null;
const listeners = new Set<() => void>();
let following = false;

function set(next: boolean) {
  if (next === live) return;
  live = next;
  listeners.forEach((listener) => listener());
}

/** One system listener for the whole app, kept for good: a component that mounts later starts right. */
function follow() {
  if (following) return;
  following = true;
  AccessibilityInfo.addEventListener('reduceMotionChanged', set);
  void AccessibilityInfo.isReduceMotionEnabled().then(set);
}

function subscribe(listener: () => void) {
  follow();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while the person asks for less motion: replace every move with a fade of `durations.reduced`. */
export function useReducedMotion(): boolean {
  const atStart = useReducedMotionAtStart();
  const now = useSyncExternalStore(
    subscribe,
    () => live,
    () => null,
  );
  return now ?? atStart;
}
