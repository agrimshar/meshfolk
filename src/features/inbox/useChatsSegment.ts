// The Chats segment of Inbox: its rows a page at a time, its states, opening a chat, and whom to say
// hello to while there is none. The list is kept fresh by the live events and useInbox.
import { useMemo } from 'react';

import { useSession } from '@/features/auth/session';
import { chatRows, type ChatRowVM } from '@/features/chat/chatList';
import { useOpenDirectChat } from '@/features/chat/open';
import { useChatsQuery, useMoreChats } from '@/features/chat/queries';
import { useUnsentMessages } from '@/features/chat/useMessages';
import { useNetworkQuery } from '@/features/network/queries';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';

import { inboxCopy } from './model';
import { useClock } from './useClock';

/** Enough to start with; everybody else is under Network. */
const HELLOS = 5;

export type HelloVM = {
  id: string;
  firstName: string;
  face: number;
  buttonLabel: string;
  /** "Say hello to Priya". */
  accessibilityLabel: string;
  opening: boolean;
  open: () => void;
};

export type ChatsSegmentModel = {
  status: 'loading' | 'error' | 'ready';
  error: string | null;
  retry: () => void;
  /** No chats. `people`: the ones I met last. Without any, `action` leads to my code. */
  empty: {
    title: string;
    body: string;
    people: HelloVM[];
    error: string | null;
    action: { label: string; onPress: () => void } | undefined;
  } | null;
  /** Newest first. An unchanged chat keeps its row object, so the list draws only what changed. */
  rows: ChatRowVM[];
  open: (row: ChatRowVM) => void;
  loadMore: () => void;
  loadingMore: boolean;
};

const openRow = (row: ChatRowVM) => nav.push(row.href);

export function useChatsSegment(): ChatsSegmentModel {
  const { userId } = useSession();
  const chats = useChatsQuery();
  const more = useMoreChats();
  const network = useNetworkQuery();
  const hello = useOpenDirectChat();

  // After midnight "9:41 PM" is "Yesterday".
  const day = useClock().toDateString();
  const toRows = useMemo(() => chatRows(userId, new Date(day)), [userId, day]);
  const unsent = useUnsentMessages();
  const rows = useMemo(() => toRows(chats.data ?? [], unsent), [toRows, chats.data, unsent]);

  const none = chats.data?.length === 0;
  const met = (network.data ?? [])
    .filter((c) => c.kind === 'met')
    .sort((a, b) => b.connected_at.localeCompare(a.connected_at))
    .slice(0, HELLOS);
  // An empty list waits for the network, so its words and its step do not change under a finger.
  const status = chats.data && (!none || !network.isPending) ? 'ready' : chats.isError ? 'error' : 'loading';
  const copy = inboxCopy.emptyChats;

  return {
    status,
    error: status === 'error' ? errorText(chats.error, 'load') : null,
    retry: () => void chats.refetch(),
    empty:
      status === 'ready' && none
        ? {
            title: copy.title,
            body: met.length > 0 ? copy.some : copy.none,
            people: met.map((c) => ({
              id: c.id,
              firstName: c.first_name,
              face: c.avatar,
              buttonLabel: copy.hello,
              accessibilityLabel: `${copy.hello} to ${c.first_name}`,
              opening: hello.pendingId === c.id,
              open: () => hello.open(c.id),
            })),
            error: hello.error,
            action: met.length > 0 ? undefined : { label: copy.action, onPress: () => nav.push(routes.meet) },
          }
        : null,
    rows,
    open: openRow,
    loadMore: more.loadMore,
    loadingMore: more.loading,
  };
}
