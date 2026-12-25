import { IsFocusedContext } from 'expo-router/build/react-navigation/core/useIsFocused.js';
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';

// Which popups are on screen, so that a popup nobody pressed for ("Nora scanned your code") waits
// until the one the person is busy with has closed. A phone shows one popup at a time.
let ofScreens = 0;
let all = 0;
const listeners = new Set<() => void>();

function count(waiting: boolean, by: 1 | -1) {
  all += by;
  if (!waiting) ofScreens += by;
  listeners.forEach((listen) => listen());
}

function subscribe(listen: () => void) {
  listeners.add(listen);
  return () => {
    listeners.delete(listen);
  };
}

/** Around popups that come by themselves (MeetPopups): they do not hold each other up. */
export const WaitingPopups = createContext(false);

/** Popup: counted from its mount until its exit has played. */
export function useCountsAsPopup(mounted: boolean): void {
  const waiting = useContext(WaitingPopups);
  useEffect(() => {
    if (!mounted) return undefined;
    count(waiting, 1);
    return () => count(waiting, -1);
  }, [mounted, waiting]);
}

/** Is a popup of a screen open? Those inside WaitingPopups are left out. */
export function useScreenPopupOpen(): boolean {
  return useSyncExternalStore(subscribe, () => ofScreens > 0, () => false);
}

/** Is any popup open? The camera reads no code behind one. */
export function useAnyPopupOpen(): boolean {
  return useSyncExternalStore(subscribe, () => all > 0, () => false);
}

let held = false;

/** App lock: while the app is locked no popup shows. One that was open comes back with its draft. */
export function holdPopups(on: boolean): void {
  if (held === on) return;
  held = on;
  listeners.forEach((listen) => listen());
}

export function usePopupsHeld(): boolean {
  return useSyncExternalStore(subscribe, () => held, () => false);
}

/**
 * Is the screen a popup belongs to in front? A tapped notification or an opened link can put another
 * screen over it: the popup leaves with its screen, and is back with its draft when the person is.
 * Always true for a popup that belongs to no screen (MeetPopups, PushHost). expo-router's own
 * useIsFocused throws there, so this reads what it reads.
 */
export function useOwnScreenInFront(): boolean {
  return useContext(IsFocusedContext) ?? true;
}
