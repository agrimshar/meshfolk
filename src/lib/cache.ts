// Small, shared edits to cached server data, used by Realtime (src/lib/realtime.ts) and the
// queued message send (src/features/chat/offline.ts).
import type { InfiniteData, QueryClient } from '@tanstack/react-query';

import type { Message, Uuid } from './api.types';
import { queryKeys } from './queryKeys';

/** The messages of one chat: pages of 50, each newest first; page 0 is the newest. */
export type MessagePages = InfiniteData<Message[], number | undefined>;

/**
 * Put messages into a chat's cached pages (newest first), once each. A chat that is not
 * loaded is left alone: it fetches fresh when opened.
 */
export function upsertMessages(client: QueryClient, conversationId: Uuid, messages: readonly Message[]) {
  client.setQueryData<MessagePages>(queryKeys.messages(conversationId), (data) => {
    if (!data || data.pages.length === 0) return data;
    const known = new Set<number>();
    for (const page of data.pages) for (const m of page) known.add(m.id);
    const fresh = messages.filter((m) => !known.has(m.id));
    if (fresh.length === 0) return data;
    const first = [...fresh, ...data.pages[0]].sort((a, b) => b.id - a.id);
    return { ...data, pages: [first, ...data.pages.slice(1)] };
  });
}
