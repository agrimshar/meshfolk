// A new message in any chat I am in: that chat's cached messages (inserted in place), the Chats
// list (last message, unread) and, after a system line ("Priya left"), the chat's members.
// The server sends nothing to someone who has left: my own "left" line comes with a refetch.
import type { Message } from '../api.types';
import { api } from '../backend';
import { keepNewestMessages, upsertMessages } from '../cache';
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

/** Several messages at once refresh the Chats list once. */
const LIST_DELAY_MS = 300;

export const chats: LiveDomain = ({ client, log, later }) => {
  let listWaits = false;
  /** The version of the Chats list at the last catch-up. */
  let seen: string | undefined;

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
    // Messages have no version of their own, but a new one changes that of the Chats list. Not
    // `changed`: a chat can be on screen with the list never loaded. So whatever is read after this
    // version came is as new as it: the open chat now, its newest page, any other as it opens.
    onCatchUp: ({ versions }) => {
      const news = !versions || versions.chats !== seen;
      seen = versions?.chats;
      for (const query of client.getQueryCache().findAll({ queryKey: queryKeys.messagesAll })) {
        const { queryKey } = query;
        // The last read failed: once more, whatever the version.
        const due = news || query.state.isInvalidated;
        if (query.isActive()) {
          if (due) void client.refetchQueries({ queryKey, exact: true });
        } else if (news) {
          keepNewestMessages(client, String(queryKey[1]));
          void client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
        }
      }
    },
  };
};
