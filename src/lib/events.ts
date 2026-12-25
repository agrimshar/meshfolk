// App-wide events that are not server data: someone connected with me (a scan, my code being
// scanned). Listeners live in feature modules (src/features/meet/connected.ts).
import type { Uuid } from './api.types';

export type ConnectedEvent = {
  contactId: Uuid;
  /** 'scan': I scanned them. 'notification': the server told me (my code was scanned, or the echo of my scan). */
  source: 'scan' | 'notification';
  /** What the scan did (F22). A reconnection arrives as 'connected'. */
  outcome: 'connected' | 'upgraded' | 'already';
  /** Only with 'already', from a notification: the two of us met again today. */
  metAgain?: boolean;
  /** True when it arrived live; false when catch-up replayed it. */
  live: boolean;
};

/**
 * A `connected` notification replayed by catch-up (src/lib/realtime/) still opens the popup if
 * it is this recent: the line in a full room can be gone for minutes, and both phones celebrate.
 * src/features/meet/connected.ts ignores a second one for the same person inside the same window.
 */
export const CONNECTED_REPLAY_MS = 10 * 60 * 1000;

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
  /** Somebody's phone camera opened my code as a link, just now (src/lib/realtime/codes.ts). */
  codeHeld: emitter<void>(),
  /** They said yes to my ask through a link while the app was closed (src/lib/realtime/connections.ts). */
  linkYes: emitter<void>(),
  /** I sent an ask (src/features/push asks about notifications after the first one). */
  asked: emitter<void>(),
};
