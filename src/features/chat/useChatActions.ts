// What changes a whole chat: mute, leave, delete. Each writes its answer into the cached chat and
// the Chats list, so both are true before the next load.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useToast } from '@/components';
import type { ChatDetail, ChatListItem } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { discardQueued, offlineKeys } from '@/lib/offlineQueue';
import { queryKeys } from '@/lib/queryKeys';

import { chatCopy } from './model';

export function useChatActions({ conversationId, stopTyping, close }: {
  conversationId: string;
  /** Before I leave or delete: "stopped typing" is refused afterwards. */
  stopTyping: () => void;
  /** Closes the popup that asked, once it went through. */
  close: () => void;
}) {
  const client = useQueryClient();
  const toast = useToast();
  // A direct chat that ends (Block, Delete chat, Remove from network): Inbox on Chats (F14).
  const closeChat = () => nav.dismissTo(routes.inboxChats);
  const editList = (change: (list: ChatListItem[]) => ChatListItem[]) =>
    client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) => list && change(list));
  const dropUnsent = () => discardQueued(client, offlineKeys.sendMessage, (v) => v.conversation_id === conversationId);

  const mute = useMutation({
    mutationFn: (muted: boolean) => api.setMuted(conversationId, muted).then(() => muted),
    onSuccess: (muted) => {
      client.setQueryData<ChatDetail>(queryKeys.conversation(conversationId), (old) => old && { ...old, me: { ...old.me, muted } });
      editList((list) => list.map((c) => (c.id === conversationId ? { ...c, muted } : c)));
      close();
      toast.show(muted ? chatCopy.menu.muted : chatCopy.menu.unmuted);
    },
  });

  const leave = useMutation({
    mutationFn: () => api.leaveConversation(conversationId),
    onMutate: stopTyping,
    onSuccess: () => {
      haptics.warning();
      // I read as left at once, so the screen leaves the private channel and never joins it again.
      client.setQueryData<ChatDetail>(
        queryKeys.conversation(conversationId),
        (old) => old && { ...old, can_send: false, me: { ...old.me, left_at: new Date().toISOString() } },
      );
      void client.invalidateQueries({ queryKey: queryKeys.chats });
      void client.invalidateQueries({ queryKey: queryKeys.inbox });
      dropUnsent();
      close();
      nav.back(routes.inboxChats);
    },
  });

  const remove = useMutation({
    mutationFn: () => api.deleteConversation(conversationId),
    onMutate: stopTyping,
    onSuccess: () => {
      haptics.warning();
      close();
      editList((list) => list.filter((c) => c.id !== conversationId));
      closeChat();
      dropUnsent();
      // After the way out: the older messages must not show if the chat opens again.
      client.removeQueries({ queryKey: queryKeys.messages(conversationId), exact: true });
      client.removeQueries({ queryKey: queryKeys.conversation(conversationId), exact: true });
      void client.invalidateQueries({ queryKey: queryKeys.chats });
    },
  });

  return { mute, leave, remove, closeChat };
}
