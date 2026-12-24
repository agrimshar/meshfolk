// Writing in one chat: the draft, sending through the offline queue, and what can be done with a
// message that did not go.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import type { Message } from '@/lib/api.types';
import { haptics } from '@/lib/haptics';
import { newClientId } from '@/lib/ids';
import { discardQueued, offlineKeys } from '@/lib/offlineQueue';

import { setDraft, useDraft } from './drafts';
import type { SendMessageVariables } from './offline';

const MAX_MESSAGE = 2000;
/** All messages share one queue scope: they are sent in the order they were written. */
const SEND_SCOPE = { id: 'send-message' };

export type Sending = {
  value: string;
  write: (text: string) => void;
  /** Puts words into the composer and the keyboard under them. Sends nothing. */
  fill: (text: string) => void;
  send: (text: string) => void;
  /** The same words again. */
  retry: (key: string | null) => void;
  /** The words go back into the composer, before anything already in it. */
  edit: (key: string | null) => void;
  discard: (key: string | null) => void;
  /** Goes up when the composer should take the keyboard. */
  focusCount: number;
};

export function useSending(conversationId: string, { prefill, onSend }: { prefill: string; onSend: () => void }): Sending {
  const client = useQueryClient();
  const draft = useDraft(conversationId);
  const value = draft ?? prefill;
  const [focusCount, setFocusCount] = useState(0);

  const mutation = useMutation<Message, unknown, SendMessageVariables>({
    mutationKey: offlineKeys.sendMessage,
    scope: SEND_SCOPE,
  });

  const failed = (key: string | null) =>
    key
      ? client.getMutationCache().find({
          mutationKey: offlineKeys.sendMessage,
          predicate: (m) =>
            m.state.status === 'error' && (m.state.variables as SendMessageVariables | undefined)?.client_id === key,
        })
      : undefined;
  const discard = (key: string | null) => {
    if (key) discardQueued(client, offlineKeys.sendMessage, (v) => v.client_id === key);
  };
  const write = (text: string) => setDraft(conversationId, text.slice(0, MAX_MESSAGE));
  const fill = (text: string) => {
    write(text);
    setFocusCount((n) => n + 1);
  };

  return {
    value,
    write,
    fill,
    focusCount,
    send: (text) => {
      const body = text.trim();
      if (!body || body.length > MAX_MESSAGE) return;
      onSend();
      mutation.mutate({ conversation_id: conversationId, body, client_id: newClientId(), sent_at: new Date().toISOString() });
      haptics.light();
    },
    retry: (key) => {
      const variables = failed(key)?.state.variables as SendMessageVariables | undefined;
      if (!variables) return;
      discard(key);
      // Same client_id: if the first try did reach the server, the message is stored once.
      mutation.mutate(variables);
    },
    edit: (key) => {
      const variables = failed(key)?.state.variables as SendMessageVariables | undefined;
      if (!variables) return;
      discard(key);
      fill([variables.body, value.trim()].filter(Boolean).join('\n'));
    },
    discard,
  };
}
