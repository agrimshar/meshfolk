// The messages of a chat on this device: what one read of it brings, and what comes in between.
// Used by the open chat (src/features/chat/useMessages.ts), Realtime (src/lib/realtime/) and the
// queued send (src/features/chat/offline.ts).
//
// A message that was shown stays. Two things could take it away, and neither does: an answer that
// the server read just before the message came (upsertMessages puts it in again), and a read of the
// newest page alone (loadMessages keeps the older ones that it meets).
import type { QueryClient } from '@tanstack/react-query';

import type { Message, Uuid } from './api.types';
import { queryKeys } from './queryKeys';

/** One chat's messages, as cached and saved. */
export type ChatMessages = {
  /** Newest first, each once, none missing in between. */
  list: Message[];
  /** The server has older ones. */
  older: boolean;
  /** The newest id of the last answer. A live message after it is newer: one before that may have been missed. */
  upTo: number;
};

/** One read. Fewer than this: there are no older ones. */
export const MESSAGES_PAGE = 50;

/** Reads one page of a chat, newest first: the newest, or the ones before a message. */
export type ReadPage = (before: number | undefined) => Promise<Message[]>;

/**
 * What a chat's query loads: the newest page, joined to the older ones that are here already.
 *
 * It reads further back only when that page does not reach the last answer (more than a page is
 * new), or when the query was invalidated (a block, an unblock or a new name changes messages of
 * any age), and then at most as many messages as were here: a thread does not shrink under its
 * reader, and a chat that waited for weeks still opens with one read.
 */
export async function loadMessages(client: QueryClient, conversationId: Uuid, read: ReadPage): Promise<ChatMessages> {
  const queryKey = queryKeys.messages(conversationId);
  const state = client.getQueryState<ChatMessages>(queryKey);
  const here = state?.data?.list.length ?? 0;
  const known = state?.data && !state.isInvalidated ? state.data.upTo : 0;

  const list: Message[] = [];
  let older = true;
  let oldest = Infinity;
  do {
    const page = await read(list.at(-1)?.id);
    list.push(...page);
    older = page.length >= MESSAGES_PAGE;
    oldest = page.at(-1)?.id ?? oldest;
  } while (older && oldest > known && list.length < here);

  // Asked now, not before: an older page may have come meanwhile.
  const now = client.getQueryData<ChatMessages>(queryKey);
  const rest = older && now && oldest <= known ? now.list.filter((m) => m.id < oldest) : [];
  return {
    list: [...list, ...rest],
    older: now && rest.length > 0 ? now.older : older,
    upTo: list[0]?.id ?? 0,
  };
}

/** The page before `before`, at the end of the list, if the list still ends there. */
export function addOlderMessages(client: QueryClient, conversationId: Uuid, before: number, page: readonly Message[]) {
  change(client, conversationId, (data) =>
    data.list.at(-1)?.id === before ? { ...data, list: [...data.list, ...page], older: page.length >= MESSAGES_PAGE } : data,
  );
}

/** A chat that nobody has open keeps its newest page: the older ones are read again when somebody scrolls there. */
export function keepNewestMessages(client: QueryClient, conversationId: Uuid) {
  if (client.getQueryCache().find({ queryKey: queryKeys.messages(conversationId), exact: true })?.isActive()) return;
  change(client, conversationId, (data) =>
    data.list.length > MESSAGES_PAGE ? { ...data, list: data.list.slice(0, MESSAGES_PAGE), older: true } : data,
  );
}

/**
 * Puts messages into a chat, once each. A chat that is not loaded is left alone: it is read when
 * it opens. While a read is on its way its answer may be older than these messages, so they go in
 * again the moment it is here, before anything is drawn.
 */
export function upsertMessages(client: QueryClient, conversationId: Uuid, messages: readonly Message[]) {
  const put = () =>
    change(client, conversationId, (data) => {
      const known = new Set(data.list.map((m) => m.id));
      const fresh = messages.filter((m) => !known.has(m.id));
      return fresh.length === 0 ? data : { ...data, list: [...fresh, ...data.list].sort((a, b) => b.id - a.id) };
    });
  put();
  const cache = client.getQueryCache();
  const query = cache.find({ queryKey: queryKeys.messages(conversationId), exact: true });
  if (query?.state.fetchStatus !== 'fetching') return;
  const stop = cache.subscribe((event) => {
    if (event.query !== query || (event.type !== 'removed' && query.state.fetchStatus === 'fetching')) return;
    stop();
    put();
  });
}

/** An edit here says nothing about the server: what was due for another read still is. */
function change(client: QueryClient, conversationId: Uuid, edit: (data: ChatMessages) => ChatMessages) {
  const queryKey = queryKeys.messages(conversationId);
  const state = client.getQueryState<ChatMessages>(queryKey);
  if (!state?.data) return;
  const next = edit(state.data);
  if (next === state.data) return;
  const { dataUpdatedAt, isInvalidated } = state;
  client.setQueryData<ChatMessages>(queryKey, next, { updatedAt: dataUpdatedAt });
  if (isInvalidated) void client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
}
