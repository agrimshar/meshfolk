// The ask behind an introduction chat: its openers speak of it, and it says whom the introducer's
// one line was for. The chat itself does not say which ask led to it, so it is looked up in my own
// requests, and only while something in the chat depends on it.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import type { InboxRequest, Uuid } from '@/lib/api.types';
import { queryKeys } from '@/lib/queryKeys';

import { useInboxQuery, usePastQuery } from '../inbox/queries';

/** Also for the person who introduced: they may have introduced several people for one ask. */
const ledTo = (conversationId: Uuid) => (r: InboxRequest) =>
  r.conversation_id === conversationId || Boolean(r.targets?.some((t) => t.conversation_id === conversationId));

/**
 * `openers`: this chat may offer openers. `ready`: the ask is known, or both lists have been asked
 * and hold none. Once ready it stays so, and a list that loads again takes nothing off the screen.
 * `line`: the thread shows an opening line that needs it. An ask that led to a chat stays what it
 * was, so for that alone the past requests are read once and not again.
 */
export function useAskBehind(conversationId: string, { openers, line }: { openers: boolean; line: boolean }): { ask: InboxRequest | null; ready: boolean } {
  const client = useQueryClient();
  const inbox = useInboxQuery();
  const inInbox = inbox.data?.find(ledTo(conversationId));
  const pastIsHere = client.getQueryData(queryKeys.pastRequests) !== undefined;
  const past = usePastQuery(!inInbox && (openers || (line && !pastIsHere)));
  const ask = inInbox ?? past.data?.find(ledTo(conversationId)) ?? null;

  // Offline there is nothing to wait for ('paused').
  const answered = [inbox, past].every((q) => (q.isFetched && !q.isFetching) || q.fetchStatus === 'paused');
  const [readyFor, setReadyFor] = useState<string | null>(null);
  if (openers && (ask || answered) && readyFor !== conversationId) setReadyFor(conversationId);
  return { ask, ready: readyFor === conversationId };
}
