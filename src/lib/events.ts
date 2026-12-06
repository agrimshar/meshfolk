// App-wide events that are not server data: someone connected with me (a scan, my code being
// scanned). Listeners live in feature modules (src/features/meet/connected.ts).
import type { Uuid } from './api.types';

export type ConnectedEvent = {
  contactId: Uuid;
  /** 'scan': I scanned them. 'notification': the server told me (my code was scanned, or the echo of my scan). */
  source: 'scan' | 'notification';
  /** What the scan did (F22). A reconnection arrives as 'connected'. */
  outcome: 'connected' | 'upgraded' | 'already';
  /** True when it arrived live; false when catch-up replayed it. */
  live: boolean;
};

/**
 * A `connected` notification replayed by catch-up (src/lib/realtime.ts) still opens the popup if
 * it is this recent; src/features/meet/connected.ts ignores a second one for the same person
 * inside the same window.
 */
export const CONNECTED_REPLAY_MS = 2 * 60 * 1000;

type Listener<T> = (event: T) => void;

function emitter<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    on(listener: Listener<T>) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(event: T) {
      listeners.forEach((l) => l(event));
    },
  };
}

export const appEvents = {
  connected: emitter<ConnectedEvent>(),
};
