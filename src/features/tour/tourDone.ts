// What this device remembers of the tour, under TOUR_DONE_KEY: whose it was and the parts that
// person has seen (steps.ts). The server keeps one fact, that the tour was begun
// (profiles.tour_done_at, api.markTourDone), for that person's other devices.
//
// - Web: localStorage, read when this module loads, so the first render already knows.
// - iOS and Android: AsyncStorage, read once at start. useTourDoneHere().read is false until
//   then, and the tour waits.
//
// Sign out forgets it (src/features/auth/session.tsx calls forgetTourDoneHere). Not a
// createStore store: the key is older than those, and createStore adds its own prefix.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { addSeen, parseSeen, type HintId, type Seen } from './steps';

export const TOUR_DONE_KEY = 'meshfolk.tourDone';
/** Build 1's per-tab tips kept what was closed here (createStore 'tips'). Removed once. */
const OLD_TIPS_KEY = 'meshfolk-local:tips';

const isWeb = Platform.OS === 'web';
const isServer = isWeb && typeof window === 'undefined';

type Snapshot = { read: boolean; here: Seen };

let snapshot: Snapshot = { read: isWeb, here: null };
let touched = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

if (isWeb && !isServer) {
  try {
    snapshot = { read: true, here: parseSeen(window.localStorage.getItem(TOUR_DONE_KEY)) };
    window.localStorage.removeItem(OLD_TIPS_KEY);
  } catch {
    // Storage blocked (private mode, a policy): the server's tour_done_at decides.
  }
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== TOUR_DONE_KEY) return;
    snapshot = { read: true, here: parseSeen(event.newValue ?? null) };
    emit();
  });
} else if (!isWeb) {
  void AsyncStorage.removeItem(OLD_TIPS_KEY).catch(() => undefined);
  void AsyncStorage.getItem(TOUR_DONE_KEY)
    .then((raw) => {
      // A finish before the read came back wins over the stored value.
      if (!touched) snapshot = { read: true, here: parseSeen(raw) };
    })
    .catch(() => undefined)
    .finally(() => {
      if (!snapshot.read) snapshot = { ...snapshot, read: true };
      emit();
    });
}

function write(here: Seen) {
  touched = true;
  snapshot = { read: true, here };
  if (isServer) return;
  const run = here === null ? AsyncStorage.removeItem(TOUR_DONE_KEY) : AsyncStorage.setItem(TOUR_DONE_KEY, JSON.stringify(here));
  // Not stored (storage full or blocked): this session still knows.
  void run.catch(() => undefined);
  emit();
}

/** This account has seen these parts of the tour. */
export function markSeenHere(userId: string, hints: readonly HintId[]): void {
  write(addSeen(snapshot.here, userId, hints));
}

/** Sign out: forget whose tour it was. */
export function forgetTourDoneHere(): void {
  write(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `read`: the stored value has been read. `here`: what it says. */
export function useTourDoneHere(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
