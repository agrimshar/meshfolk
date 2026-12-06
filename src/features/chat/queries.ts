// Chat server data shared with Inbox (the Chats segment and the tab dot).
import { useQuery } from '@tanstack/react-query';

import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

/** get_chats(): the Chats list, newest activity first. */
export function useChatsQuery() {
  const { status } = useSession();
  return useQuery({ queryKey: queryKeys.chats, queryFn: () => api.getChats(), enabled: status === 'ready' });
}
