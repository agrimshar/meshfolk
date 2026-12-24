// Marks a chat read while I look at it: the others see "Read 12:41 PM", and its dot goes.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useActiveFocus } from '@/features/meet/useActiveFocus';
import type { ChatListItem } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

/** A chat opened and left at once was not read. */
const LOOK_MS = 400;

/**
 * `newest`: the newest message to read (newestToRead); each new one marks the chat again. Only while
 * the app is in front: a message that comes to a phone in a pocket stays new, and its push still goes.
 */
export function useMarkRead(conversationId: string, isMember: boolean, newest: number | undefined) {
  const client = useQueryClient();
  const { active } = useActiveFocus();
  useEffect(() => {
    if (!active || !isMember) return undefined;
    const timer = setTimeout(() => {
      api
        .markRead(conversationId)
        .then(() => {
          client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) =>
            list?.some((c) => c.id === conversationId && c.unread)
              ? list.map((c) => (c.id === conversationId ? { ...c, unread: false } : c))
              : undefined,
          );
        })
        .catch(() => undefined);
    }, LOOK_MS);
    return () => clearTimeout(timer);
  }, [active, isMember, conversationId, newest, client]);
}
