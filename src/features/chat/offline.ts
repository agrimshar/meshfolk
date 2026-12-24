// Queued chat messages (handoff "When something goes wrong": messages queue and send on
// reconnect). Imported once by src/lib/offline.ts.
//
// A message carries a client_id made on the device, so a send that reached the server but
// whose answer was lost is stored once when it is sent again.
//
// A send the server refuses with not_allowed (a direct chat after a block, either side, or
// after a both-ways removal: brief 03 D15) is dropped, not kept as "Not sent." with "Try
// again": a retry can never work, and a failed bubble would tell a block apart from a
// removal. The chat is refetched, so can_send turns false and the composer gives way to
// "You're not connected. Scan each other's code in person to connect again." That also
// covers a message queued offline, and a chat that was open when the block happened.
import type { ChatListItem, Message, Uuid } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { upsertMessages } from '@/lib/cache';
import { errorCode } from '@/lib/errors';
import { offlineKeys, registerOfflineMutation } from '@/lib/offlineQueue';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';

import { withSent } from './chatList';

/** The variables of a queued message. JSON only: they are persisted while offline. */
export type SendMessageVariables = {
  conversation_id: Uuid;
  body: string;
  client_id: Uuid;
  /** When the person tapped send (device clock), to order the pending bubble. */
  sent_at: string;
};

registerOfflineMutation<Message, SendMessageVariables>(
  offlineKeys.sendMessage,
  (v) => api.sendMessage({ conversation_id: v.conversation_id, body: v.body, client_id: v.client_id }),
  {
    onSuccess: (message) => {
      upsertMessages(queryClient, message.conversation_id, [message]);
      // At once: the row in the Chats list must not go back to the message before it.
      queryClient.setQueryData<ChatListItem[]>(queryKeys.chats, (list) => list && withSent(list, message));
      void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    },
    onError: (error, v) => {
      if (errorCode(error) !== 'not_allowed') return;
      // After the mutation has stored its error state (this runs just before).
      setTimeout(() => dropRefused(v.client_id), 0);
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(v.conversation_id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    },
  },
);

/** Take a refused message out of the mutation cache, so no restart brings it back as "Not sent". */
function dropRefused(clientId: Uuid) {
  const cache = queryClient.getMutationCache();
  for (const m of cache.findAll({ mutationKey: offlineKeys.sendMessage })) {
    if ((m.state.variables as SendMessageVariables | undefined)?.client_id === clientId && m.state.status === 'error') {
      cache.remove(m);
    }
  }
}
