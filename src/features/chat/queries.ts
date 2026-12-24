// The Chats list, shared by the Chats segment, the Inbox dot and the news of a yes. One flat list
// under one key, newest first, read a page at a time.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useSession } from '@/features/auth/session';
import type { ChatListItem } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

import { CHATS_PAGE, nextChatsFrom, withChats } from './chatList';

const loadPage = (list: readonly ChatListItem[]) => api.getChats({ before: nextChatsFrom(list), limit: CHATS_PAGE });

/** The list again, as far down as it was read before. */
async function loadChats(have: number): Promise<ChatListItem[]> {
  let list: ChatListItem[] = [];
  for (;;) {
    const page = await loadPage(list);
    list = withChats(list, page);
    if (page.length < CHATS_PAGE || list.length >= have) return list;
  }
}

/** get_chats(), as many pages as were read so far. */
export function useChatsQuery() {
  const { status } = useSession();
  const client = useQueryClient();
  return useQuery({
    queryKey: queryKeys.chats,
    queryFn: () => loadChats(client.getQueryData<ChatListItem[]>(queryKeys.chats)?.length ?? 0),
    enabled: status === 'ready',
  });
}

/** Adds the next page to the list when its end is near. A failed page is asked for again at the next scroll. */
export function useMoreChats(): { loading: boolean; loadMore: () => void } {
  const client = useQueryClient();
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  // The last chat there is, once a page came back short.
  const end = useRef<string | null>(null);
  const loadMore = useCallback(() => {
    const list = client.getQueryData<ChatListItem[]>(queryKeys.chats) ?? [];
    const last = list[list.length - 1];
    if (busy.current || !last || list.length < CHATS_PAGE || end.current === last.id) return;
    busy.current = true;
    setLoading(true);
    loadPage(list)
      .then((page) => {
        const all = client.setQueryData<ChatListItem[]>(queryKeys.chats, (now) => withChats(now ?? list, page)) ?? [];
        if (page.length < CHATS_PAGE) end.current = all[all.length - 1]?.id ?? null;
      })
      .catch(() => undefined)
      .finally(() => {
        busy.current = false;
        setLoading(false);
      });
  }, [client]);
  return { loading, loadMore };
}
