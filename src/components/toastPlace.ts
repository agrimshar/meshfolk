import { useEffect, useSyncExternalStore } from 'react';

import { useTheme } from '@/theme';

import { useOwnScreenInFront } from './openPopups';

// Where a toast stands, so that it lies on nothing. What floats at the foot of the screen (the tab
// bar, a composer) says how high it reaches; the toast stands over the highest, and says how high it
// reaches itself, so that lists end above it for as long as it shows. All in pixels from the bottom
// of the window.

type Floor = { height: number; onKeyboard: boolean };
const floors = new Set<Floor>();
/** The highest of each kind. New objects only when a number changes. */
let highest = { still: 0, onKeyboard: 0 };
let toastTop = 0;
const listeners = new Set<() => void>();

const subscribe = (listen: () => void) => {
  listeners.add(listen);
  return () => {
    listeners.delete(listen);
  };
};
const tell = () => listeners.forEach((listen) => listen());

function measure() {
  const reach = (onKeyboard: boolean) => Math.max(0, ...[...floors].filter((f) => f.onKeyboard === onKeyboard).map((f) => f.height));
  const next = { still: reach(false), onKeyboard: reach(true) };
  if (next.still === highest.still && next.onKeyboard === highest.onKeyboard) return;
  highest = next;
  tell();
}

/**
 * Something floats at the foot of this screen, `height` high from the bottom of the window (0: not
 * now). `onKeyboard`: it rises with the keyboard (a composer).
 */
export function useToastFloor(height: number, onKeyboard = false): void {
  const inFront = useOwnScreenInFront();
  useEffect(() => {
    if (!inFront || height <= 0) return undefined;
    const floor = { height, onKeyboard };
    floors.add(floor);
    measure();
    return () => {
      floors.delete(floor);
      measure();
    };
  }, [inFront, height, onKeyboard]);
}

/** For ToastProvider. */
export function useHighestFloor(): typeof highest {
  return useSyncExternalStore(subscribe, () => highest, () => highest);
}

/** For ToastProvider: how high the toast reaches that shows now, 0 for none. */
export function setToastTop(top: number): void {
  if (top === toastTop) return;
  toastTop = top;
  tell();
}

/** How high the toast reaches that shows now, 0 while there is none. */
export function useToastTop(): number {
  return useSyncExternalStore(subscribe, () => toastTop, () => 0);
}

/** Room that a list leaves at its foot, or more while a toast needs it: what scrolls ends 12px over it. */
export function useClearOfToast(room: number): number {
  const { space } = useTheme();
  const top = useToastTop();
  return top > 0 ? Math.max(room, top + space[3]) : room;
}
