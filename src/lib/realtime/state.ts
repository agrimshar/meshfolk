// Whether live updates arrive now, and the last events (development harness and debugging).
import { createStore, useStore } from '../store';

/** connecting: the first join. down: polling every 15 s until the channel is back. */
export type LiveState = 'off' | 'connecting' | 'live' | 'down';

export type RealtimeState = {
  status: LiveState;
  /** The last 40 events, newest first. */
  log: string[];
};

export const realtimeStore = createStore<RealtimeState>({ status: 'off', log: [] });

export function useRealtimeState(): RealtimeState {
  return useStore(realtimeStore);
}

/**
 * True once the server has said which of my lists changed, and those were asked for again. From then
 * on a list that is not being fetched is current: one that did not change is never fetched at all.
 */
export const caughtUpStore = createStore(false);

export function setStatus(status: LiveState) {
  realtimeStore.set((s) => (s.status === status ? s : { ...s, status }));
}

export function log(text: string) {
  const line = `${new Date().toISOString().slice(11, 23)} ${text}`;
  realtimeStore.set((s) => ({ ...s, log: [line, ...s.log].slice(0, 40) }));
}
