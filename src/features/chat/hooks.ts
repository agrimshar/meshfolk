// One chat, put together for ChatScreen: every word, state and action it shows.
//
//   thread     useMessages (what the server has, and mine on their way), thread.ts (bubbles, days, runs)
//   writing    useSending (draft, queue, failed messages), useTyping, starters.ts (first words)
//   the rest   useMarkRead, useChatMenus (mute, report, block, leave, delete)
//
// The Chats list is src/features/inbox/useChatsSegment.ts. Opening a chat with a contact: open.ts.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { ChatHeaderProps, ComposerProps } from '@/components';
import { useSession } from '@/features/auth/session';
import { useNetworkQuery } from '@/features/network/queries';
import type { ChatListItem } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { useIsOnline } from '@/lib/online';
import { queryKeys } from '@/lib/queryKeys';
import { isRouteId } from '@/lib/routes';

import { headerFromList } from './chatList';
import { chatCopy, chatHeader, firstHelloLine, focusMember, goneLine } from './model';
import { firstHello, helpStarters, introStarters, type Starters } from './starters';
import { newestToRead, openingReaders, threadItems, typingName, type ChatItemVM } from './thread';
import { useChatMenus, type ChatMenusModel } from './useChatMenus';
import { useMarkRead } from './useMarkRead';
import { useMessages } from './useMessages';
import { useSending, type Sending } from './useSending';
import { useAskBehind } from './useStarters';
import { useTyping } from './useTyping';

export { useOpenDirectChat } from './open';

/** A chat id that cannot exist reads as a chat I may not see. */
const NOT_ALLOWED = { code: 'not_allowed' } as const;

export type ChatModel = ChatMenusModel &
  Pick<Sending, 'retry' | 'edit' | 'discard'> & {
    /** 'unavailable': a chat I may not see, or an address that is no chat. */
    status: 'loading' | 'ready' | 'unavailable' | 'error';
    error: string | null;
    /** "Try again" after a failed load. */
    reload: () => void;
    headerProps: ChatHeaderProps;
    /** Above the first message of a new direct chat: who can see it. */
    topLine: string | null;
    /** Newest first. */
    items: ChatItemVM[];
    typing: { name: string } | null;
    /** Null after I left a group chat, and where I may not send. */
    composerProps: ComposerProps | null;
    /** In place of the composer: not connected any more (a direct chat, F20, D15), or I left (a group chat). */
    closedLine: string | null;
    /** The first words, while the composer is empty and I have written nothing here. */
    starters: (Starters & { fill: (opener: string) => void; sendWave: () => void }) | null;
    hasOlder: boolean;
    loadingOlder: boolean;
    loadOlder: () => void;
    /** The banner's words while the phone is offline. */
    offline: string | null;
  };

export function useChat(conversationId: string): ChatModel {
  const { userId } = useSession();
  const online = useIsOnline();
  const client = useQueryClient();
  const network = useNetworkQuery();

  // An id that is not a uuid is shown as unavailable, and nothing is asked of the server.
  const validId = isRouteId(conversationId);
  const detail = useQuery({
    queryKey: queryKeys.conversation(conversationId),
    queryFn: () => api.getChat(conversationId),
    enabled: validId,
  });
  const { query, stored, local, hasOlder, loadingOlder, loadOlder } = useMessages(conversationId, validId);

  const d = detail.data;
  const loaded = query.data !== undefined;
  const isMember = Boolean(d && !d.me.left_at);
  const canSend = Boolean(isMember && d?.can_send);
  const other = d && focusMember(d);
  const contact = d?.kind === 'direct' && other ? network.data?.find((c) => c.id === other.id) : undefined;

  // ── The first words ────────────────────────────────────────────────────────────────────
  const empty = loaded && stored.length === 0 && local.length === 0;
  const hello = d?.kind === 'direct' && empty && other && network.data ? firstHello(other.first_name, contact) : null;
  const typing = useTyping(conversationId, isMember, stored);
  const sending = useSending(conversationId, { prefill: hello?.prefill ?? '', onSend: typing.stop });

  const mayOffer = canSend && loaded && local.length === 0;
  const offered = (ask: Parameters<typeof introStarters>[0]['ask']) =>
    d?.kind === 'intro' && mayOffer && !hasOlder ? introStarters({ detail: d, messages: stored, myId: userId, ask }) : null;
  const wantsAsk = Boolean(offered(null)?.openers.length);
  // One opening line, and it was not written for me: the ask says for whom.
  const oneLine = d?.kind === 'intro' && d.me.role !== 'target' && loaded && !hasOlder && stored.filter((m) => m.kind === 'intro').length === 1;
  const { ask, ready } = useAskBehind(conversationId, { openers: wantsAsk, line: oneLine });
  const firstWords = (): Starters | null => {
    if (hello) return canSend && hello.wave ? { openers: [], wave: hello.wave } : null;
    if (d?.kind === 'direct') return mayOffer ? helpStarters(stored, userId) : null;
    // They wait for the ask, so they never change under a finger.
    return wantsAsk && !ready ? null : offered(ask);
  };
  const starters = firstWords();

  // ── The thread ─────────────────────────────────────────────────────────────────────────
  const asked = ask !== null;
  const readers = useMemo(
    () => (d ? openingReaders({ messages: stored, detail: d, whole: !hasOlder, asked }) : undefined),
    [d, stored, hasOlder, asked],
  );
  const items = useMemo(
    () =>
      threadItems({
        kind: d?.kind ?? 'direct',
        messages: stored,
        local,
        myId: userId,
        members: d?.members ?? [],
        introducer: d?.me.role === 'introducer',
        readers,
        online,
      }),
    [d, stored, local, userId, readers, online],
  );
  useMarkRead(conversationId, isMember, newestToRead(stored, userId));
  const typer = d ? typingName(typing.ids, d.members) : null;

  const menus = useChatMenus({ conversationId, detail: d, contact, items, stopTyping: typing.stop });

  // Either query failing ends the wait: the chat cannot show without both. A failed load of the
  // messages counts only while there are none to show. not_allowed wins over cached data (I may no
  // longer see this chat).
  const failure = !validId ? NOT_ALLOWED : detail.isError ? detail.error : query.isError && !loaded ? query.error : null;
  let status: ChatModel['status'] = 'loading';
  if (!validId || (detail.isError && errorCode(detail.error) === 'not_allowed')) status = 'unavailable';
  else if (d && loaded) status = 'ready';
  else if (failure) status = errorCode(failure) === 'not_allowed' ? 'unavailable' : 'error';

  // Until the chat is here its row in the Chats list says whose it is. One that is gone has no header:
  // there is no person to open and nothing to do about it.
  const gone = status === 'unavailable';
  const row = d ? undefined : client.getQueryData<ChatListItem[]>(queryKeys.chats)?.find((c) => c.id === conversationId);
  const shown = !gone && (d ? chatHeader(d, { empty, contact }) : row && headerFromList(row));
  const header = shown || { title: '', subtitle: undefined, faces: [] };

  return {
    ...menus,
    retry: sending.retry,
    edit: sending.edit,
    discard: sending.discard,
    status,
    error: gone && d ? goneLine(d) : gone || status === 'error' ? errorText(failure, 'chat') : null,
    reload: () => {
      if (!validId) return;
      void detail.refetch();
      void query.refetch();
    },
    headerProps: {
      ...header,
      onBack: () => nav.back(routes.inboxChats),
      ...(!gone && (d ?? row)?.kind === 'intro' ? { group: true, onPressTitle: d && menus.openPeople } : {}),
      // Only while they are in my network: else there is no profile to open (F14, F20).
      ...(!gone && contact && menus.directMenu ? { onPressTitle: menus.directMenu.viewProfile } : {}),
      ...(!gone && (menus.menu || menus.directMenu) ? { onMore: menus.openMenu } : {}),
    },
    topLine: d?.kind === 'direct' && empty && other ? firstHelloLine(other.first_name, contact) : null,
    items,
    typing: typer ? { name: typer } : null,
    composerProps: canSend
      ? {
          value: sending.value,
          onChangeText: sending.write,
          onSend: (text: string) => {
            sending.write('');
            sending.send(text);
          },
          onTyping: typing.start,
          autoFocus: Boolean(hello?.prefill),
          focusCount: sending.focusCount,
        }
      : null,
    closedLine: !d || canSend ? null : isMember ? chatCopy.notConnected : chatCopy.left,
    starters:
      starters && !sending.value
        ? {
            ...starters,
            fill: sending.fill,
            sendWave: () => {
              if (starters.wave) sending.send(starters.wave.text);
            },
          }
        : null,
    hasOlder,
    loadingOlder,
    loadOlder,
    offline: online ? null : chatCopy.offline,
  };
}
