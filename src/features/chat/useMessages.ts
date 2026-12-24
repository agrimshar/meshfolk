// The messages of one chat: what the server has, page by page, and mine that it does not have yet.
import { useInfiniteQuery, useMutationState } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Message } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode } from '@/lib/errors';
import { offlineKeys } from '@/lib/offlineQueue';
import { queryKeys } from '@/lib/queryKeys';
import { useRealtimeState } from '@/lib/realtime';

import type { UnsentMessage } from './chatList';
import type { SendMessageVariables } from './offline';

const PAGE = 50;

export function useMessages(conversationId: string, enabled: boolean) {
  const realtime = useRealtimeState();
  const query = useInfiniteQuery({
    queryKey: queryKeys.messages(conversationId),
    // `?? undefined`: the persisted cache restores the first page's param as null (JSON), and
    // before_id null would ask the server for id < null (400 22P02).
    queryFn: ({ pageParam }) => api.listMessages(conversationId, { before_id: pageParam ?? undefined, limit: PAGE }),
    initialPageParam: undefined as number | undefined,
    // A page can hold more than PAGE: new messages are put into the first one as they come.
    getNextPageParam: (last: Message[]) => (last.length >= PAGE ? last[last.length - 1]?.id : undefined),
    // Without a live message channel, poll so the chat never depends on Realtime alone.
    refetchInterval: realtime.status === 'live' ? false : 10000,
    enabled,
  });

  const unsent = useUnsentMessages();
  const local = useMemo(() => unsent.filter((m) => m.conversationId === conversationId), [unsent, conversationId]);

  return {
    query,
    /** The server's messages, newest first. */
    stored: useMemo(() => query.data?.pages.flat() ?? [], [query.data]),
    /** Mine that wait, are on their way or failed. */
    local,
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
