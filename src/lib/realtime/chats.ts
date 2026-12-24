// A new message in any chat I am in: that chat's cached messages (inserted in place), the Chats
// list (last message, unread) and, after a system line ("Priya left"), the chat's members.
// The server sends nothing to someone who has left: my own "left" line comes with a refetch.
import type { Message } from '../api.types';
import { api } from '../backend';
import { upsertMessages } from '../cache';
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

/** Several messages at once refresh the Chats list once. */
const LIST_DELAY_MS = 300;

export const chats: LiveDomain = ({ client, log, later }) => {
  let listWaits = false;

  function refreshListSoon() {
    if (listWaits) return;
    listWaits = true;
    later(LIST_DELAY_MS, () => {
      listWaits = false;
      void client.invalidateQueries({ queryKey: queryKeys.chats });
    });
  }

  function onMessage(message: Message) {
    log(`message ${message.kind} in ${message.conversation_id.slice(0, 8)}`);
    upsertMessages(client, message.conversation_id, [message]);
    refreshListSoon();
    if (message.kind === 'system') {
      void client.invalidateQueries({ queryKey: queryKeys.conversation(message.conversation_id) });
    }
  }

  return {
    listen: () => api.realtime.onMessage(onMessage),
    onCatchUp: ({ changed }) => {
      // Messages have no cursor of their own. A new one changes the Chats list.
      if (changed.has('chats')) {
        void client.invalidateQueries({ queryKey: queryKeys.messagesAll, refetchType: 'active' });
      }
    },
  };
};
