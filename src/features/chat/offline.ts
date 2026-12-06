// Queued chat messages (handoff "When something goes wrong": messages queue and send on
// reconnect). Imported once by src/lib/offline.ts.
//
// A message carries a client_id made on the device, so a send that reached the server but
// whose answer was lost is stored once when it is sent again.
import type { Message, Uuid } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { upsertMessages } from '@/lib/cache';
import { offlineKeys, registerOfflineMutation } from '@/lib/offlineQueue';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';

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
      void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    },
  },
);
