// The messages of one chat: what the server has, and mine that it does not have yet.
//
// Every read asks for the newest page alone and joins it to what is here (src/lib/cache.ts), whatever
// asked for it: opening the chat again, a catch-up, the poll while live updates are down. Older pages
// are read once each, as somebody scrolls to them, and let go when the chat is left.
import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import type { Message } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { addOlderMessages, keepNewestMessages, loadMessages, MESSAGES_PAGE } from '@/lib/cache';
import { errorCode } from '@/lib/errors';
import { offlineKeys } from '@/lib/offlineQueue';
import { retryIfRetryable } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';
import { useRealtimeState } from '@/lib/realtime';

import type { UnsentMessage } from './chatList';
import type { SendMessageVariables } from './offline';

const NONE: Message[] = [];

export function useMessages(conversationId: string, enabled: boolean) {
  const client = useQueryClient();
  const realtime = useRealtimeState();
  const read = (before?: number) => api.getMessages(conversationId, { before_id: before, limit: MESSAGES_PAGE });
  const query = useQuery({
    queryKey: queryKeys.messages(conversationId),
    queryFn: () => loadMessages(client, conversationId, read),
    // Without a live message channel, poll so the chat never depends on Realtime alone.
    refetchInterval: realtime.status === 'live' ? false : 10000,
    enabled,
  });
  const older = useMutation({
    mutationFn: (before: number) => read(before),
    retry: retryIfRetryable(2),
    gcTime: 0,
    onSuccess: (page, before) => addOlderMessages(client, conversationId, before, page),
  });
  // After useQuery: when this runs, its own look at the chat is over.
  useEffect(() => () => keepNewestMessages(client, conversationId), [client, conversationId]);

  const unsent = useUnsentMessages();
  const local = useMemo(() => unsent.filter((m) => m.conversationId === conversationId), [unsent, conversationId]);
  const stored = query.data?.list ?? NONE;
  const last = stored.at(-1);
  const hasOlder = Boolean(query.data?.older && last);

  return {
    query,
    /** The server's messages, newest first. */
    stored,
    /** Mine that wait, are on their way or failed. */
    local,
    hasOlder,
    loadingOlder: older.isPending,
    loadOlder: () => {
      if (hasOlder && last && !older.isPending) older.mutate(last.id);
    },
  };
}

/** Mine that wait, are on their way or failed, in every chat. */
export function useUnsentMessages(): UnsentMessage[] {
  return useMutationState({
    filters: {
      mutationKey: offlineKeys.sendMessage,
      // A send the server refused (not_allowed: a block or a both-ways removal, D15) is never
      // shown: offline.ts drops it and the composer gives way to the not-connected line.
      predicate: ({ state }) => state.status === 'pending' || (state.status === 'error' && errorCode(state.error) !== 'not_allowed'),
    },
    select: ({ state }) => {
      const v = state.variables as SendMessageVariables;
      const failed = state.status === 'error';
      return {
        conversationId: v.conversation_id,
        clientId: v.client_id,
        body: v.body,
        sentAt: v.sent_at,
        status: failed ? 'failed' : 'pending',
        code: failed ? errorCode(state.error) : null,
      } satisfies UnsentMessage;
    },
  });
}
