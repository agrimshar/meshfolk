// What a domain hands to the live updates (registry.ts lists the domains).
import type { QueryClient } from '@tanstack/react-query';

import type { AppNotification, NotificationKind, Unsubscribe, Uuid, Versions } from '../api.types';
import type { WatchedList } from './versions';

export interface LiveTools {
  userId: Uuid;
  client: QueryClient;
  /** A line for the development harness. Kinds and ids only. */
  log: (text: string) => void;
  /** setTimeout that ends with the session. */
  later: (ms: number, run: () => void) => void;
}

export interface CatchUp {
  /** The lists that are not what they were: src/lib/realtime/versions.ts fetches those again itself. */
  changed: ReadonlySet<WatchedList>;
  /** What the server said, for what is no watched list itself. Null: it does not say. */
  versions: Versions | null;
  /** Live updates were gone for a while: the app comes back to the front, online or from a lost channel. */
  wasAway: boolean;
}

export interface LiveHandler {
  /**
   * What a notification of each kind does, once per notification. `live` is false when catch-up
   * replays one. A kind that no handler names is ignored, so an older build keeps working with a
   * newer server.
   */
  notifications?: Partial<Record<NotificationKind, (notification: AppNotification, live: boolean) => void>>;
  /** After any notification, live or replayed, whatever its kind: for what reads across the domains. */
  afterNotification?: () => void;
  /** Listens for an event other than notifications (api.realtime.on...). */
  listen?: () => Promise<Unsubscribe>;
  /** After every catch-up: refetch what changes with no notification and is not a watched list. */
  onCatchUp?: (catchUp: CatchUp) => void;
}

/** One domain. Called once per start, so what it keeps ends with the session. */
export type LiveDomain = (tools: LiveTools) => LiveHandler;
