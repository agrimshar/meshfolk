// The ask behind an introduction chat, for its openers. The chat itself does not say which ask led
// to it, so it is looked up in my own requests, and only while the chat still offers openers.
import { useState } from 'react';

import { useInboxQuery, usePastQuery } from '../inbox/queries';
import type { Ask } from './starters';

/**
 * `wanted`: this chat may offer openers. `ready`: the ask is known, or both lists have been asked
 * and hold none. Once ready it stays so, and a list that loads again takes nothing off the screen.
 */
export function useAskBehind(conversationId: string, wanted: boolean): { ask: Ask | null; ready: boolean } {
  const inbox = useInboxQuery();
  const inInbox = inbox.data?.find((r) => r.conversation_id === conversationId);
  const past = usePastQuery(wanted && !inInbox);
  const ask = inInbox ?? past.data?.find((r) => r.conversation_id === conversationId) ?? null;

  // Offline there is nothing to wait for ('paused').
  const answered = [inbox, past].every((q) => (q.isFetched && !q.isFetching) || q.fetchStatus === 'paused');
  const [readyFor, setReadyFor] = useState<string | null>(null);
  if (wanted && (ask || answered) && readyFor !== conversationId) setReadyFor(conversationId);
  return { ask, ready: readyFor === conversationId };
}
