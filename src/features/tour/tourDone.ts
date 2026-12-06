// "The tour is finished on this device", kept under TOUR_DONE_KEY (handoff F17) as the id of
// the account that finished or skipped it. The server keeps the same fact in
// profiles.tour_done_at (api.markTourDone); this copy covers the time before the server
// knows: offline, or the call failed. hooks.ts sends it again when it can.
//
// - Web: localStorage, read when this module loads, so the first render already knows.
// - iOS and Android: AsyncStorage, read once at start. useTourDoneHere().read is false until
//   then, and the tour waits.
//
// Sign out forgets it (src/features/auth/session.tsx calls forgetTourDoneHere). Not a
// createStore store: the handoff names the key, and createStore adds its own prefix.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

export const TOUR_DONE_KEY = 'meshfolk.tourDone';
/** Build 1's per-tab tips kept what was closed here (createStore 'tips'). Removed once. */
const OLD_TIPS_KEY = 'meshfolk-local:tips';

const isWeb = Platform.OS === 'web';
const isServer = isWeb && typeof window === 'undefined';

type Snapshot = { read: boolean; userId: string | null };

let snapshot: Snapshot = { read: isWeb, userId: null };
let touched = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

if (isWeb && !isServer) {
  try {
    snapshot = { read: true, userId: window.localStorage.getItem(TOUR_DONE_KEY) };
    window.localStorage.removeItem(OLD_TIPS_KEY);
  } catch {
    // Storage blocked (private mode, a policy): the server's tour_done_at decides.
  }
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== TOUR_DONE_KEY) return;
    snapshot = { read: true, userId: event.newValue ?? null };
    emit();
  });
} else if (!isWeb) {
  void AsyncStorage.removeItem(OLD_TIPS_KEY).catch(() => undefined);
  void AsyncStorage.getItem(TOUR_DONE_KEY)
    .then((raw) => {
      // A finish before the read came back wins over the stored value.
      if (!touched) snapshot = { read: true, userId: raw };
    })
    .catch(() => undefined)
    .finally(() => {
      if (!snapshot.read) snapshot = { ...snapshot, read: true };
      emit();
    });
}

function write(userId: string | null) {
  touched = true;
  snapshot = { read: true, userId };
  if (isServer) return;
  const run = userId === null ? AsyncStorage.removeItem(TOUR_DONE_KEY) : AsyncStorage.setItem(TOUR_DONE_KEY, userId);
  // Not stored (storage full or blocked): this session still knows (the tour store's endedFor).
  void run.catch(() => undefined);
  emit();
}

/** Skip tour or Done: this account's tour is finished on this device. */
export function markTourDoneHere(userId: string): void {
  write(userId);
}

/** Sign out: forget whose tour was finished here. */
export function forgetTourDoneHere(): void {
  write(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `read`: the stored value has been read. `userId`: whose tour is finished on this device. */
export function useTourDoneHere(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
