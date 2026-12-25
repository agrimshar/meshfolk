// My notifications, live and caught up, each handled once.
//
// The id of the last one is kept per user on the device, so a cold start catches up too. Only
// catch-up moves it: a live notification that arrives before an older missed one never makes
// catch-up skip the older one.
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AppNotification, Unsubscribe } from '../api.types';
import { api } from '../backend';
import type { LiveHandler, LiveTools } from './types';

const PAGE = 100;
const MAX_PAGES = 5;

export interface Feed {
  listen: () => Promise<Unsubscribe>;
  /**
   * Handles every notification after the last one. `newest` is the id of my newest one, where the
   * server just said it: with nothing after the last one, nothing is read. Throws when it cannot read.
   */
  catchUp: (newest?: number) => Promise<void>;
}

const KEY = 'meshfolk-local:last-notification:';
/** Goes up at every sign-out, so a read that was still under way writes nothing after it. */
let signOuts = 0;

/** Signed out: nothing on this device says any more who was here and what they saw last. */
export async function forgetLastNotification(): Promise<void> {
  signOuts += 1;
  const keys = await AsyncStorage.getAllKeys();
  await Promise.all(keys.filter((key) => key.startsWith(KEY)).map((key) => AsyncStorage.removeItem(key)));
}

export function createFeed({ userId, log }: LiveTools, handlers: readonly LiveHandler[]): Feed {
  const key = `${KEY}${userId}`;
  const startedAt = signOuts;
  const seen = new Set<number>();
  let lastId: number | null = null;

  function remember(id: number) {
    lastId = id;
    if (startedAt === signOuts) void AsyncStorage.setItem(key, String(id)).catch(() => undefined);
  }

  function handle(notification: AppNotification, live: boolean) {
    if (seen.has(notification.id)) return;
    seen.add(notification.id);
    log(`notification ${notification.kind}${live ? '' : ' (catch-up)'}`);
    for (const handler of handlers) handler.notifications?.[notification.kind]?.(notification, live);
    for (const handler of handlers) handler.afterNotification?.();
  }

  return {
    listen: () => api.realtime.onNotification((n) => handle(n, true)),

    async catchUp(newest) {
      if (lastId === null) {
        const stored = await AsyncStorage.getItem(key).catch(() => null);
        if (stored) lastId = Number(stored);
      }
      if (lastId === null) {
        // First run on this device: nothing to replay, only learn where we are.
        remember(newest ?? (await api.listNotifications({ limit: 1 })).at(-1)?.id ?? 0);
        return;
      }
      if (newest !== undefined && newest <= lastId) return;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const batch: AppNotification[] = await api.listNotifications({ after_id: lastId, limit: PAGE });
        for (const notification of batch) {
          handle(notification, false);
          remember(notification.id);
        }
        if (batch.length < PAGE) break;
      }
    },
  };
}
