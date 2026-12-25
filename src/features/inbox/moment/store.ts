// What this phone has told me. Forgotten when I sign out (createStore); a chat I have read since
// is no news then either (freshMoments).
import { createStore } from '@/lib/store';

export type MomentMemory = {
  /** Moments shown, by key. */
  seen: string[];
  /** Asks this phone has shown as open. */
  watched: string[];
};

/** More than the Inbox ever holds. */
const KEEP = 200;

export const momentStore = createStore<MomentMemory>({ seen: [], watched: [] }, { persistKey: 'intro-moments' });

/** The chats whose moment is on screen, or was left with its button. In memory: the next start asks again. */
export const toldStore = createStore<readonly string[]>([]);

const add = (all: readonly string[], more: readonly string[]) => [...all, ...more.filter((x) => !all.includes(x))].slice(-KEEP);

export function markMomentSeen(...keys: string[]) {
  const { seen } = momentStore.get();
  if (keys.some((k) => !seen.includes(k))) momentStore.set((m) => ({ ...m, seen: add(m.seen, keys) }));
}

export function watchAsks(ids: readonly string[]) {
  const { watched } = momentStore.get();
  if (ids.some((id) => !watched.includes(id))) momentStore.set((m) => ({ ...m, watched: add(m.watched, ids) }));
}
