// One chat: messages, sending (queued offline), retry, typing, read receipts, the menus.
// The Chats list itself is in src/features/inbox/hooks.ts (useInbox().chats).
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useChat(conversationId)   Direct chat (13, 18, 49), group chat (26, 33, 41, 42, 57). {
//   status ('loading' | 'ready' | 'unavailable' | 'error'; 'unavailable' also for an id that
//     is not a uuid, with no request; 'error' when either load fails), error,
//   reload() ("Try again" after a failed load: loads the chat and its messages again),
//   headerProps (spread into <ChatHeader>; onPressTitle: a direct chat opens their profile, a
//     group chat opens "People in this chat" (F14); onMore in a chat I am still in: after I
//     left a group chat there is no More button),
//   topLine (direct chat before the first message: <SystemLine> at the top of the thread,
//     i.e. the inverted list's ListFooterComponent; else null),
//   items (ChatItemVM[], newest first: render with an inverted FlatList, keyExtractor
//     item.key. type 'system' -> <SystemLine text>; type 'bubble' -> <Bubble kind text
//     senderName senderFace failed>, then <ReadReceipt text={receipt}> when receipt is set
//     (only on my newest message when nothing follows it), then <NotSentNotice
//     onRetry={() => retry(item.retryKey)}> when failed),
//   retry(retryKey),
//   typing ({ name } -> <TypingDots name> as the inverted list's ListHeaderComponent, i.e.
//     under the newest message; or null),
//   composerProps (spread into <Composer>; null after I left, and while I may not send:
//     show no composer),
//   notConnectedLine ("You're not connected. Scan each other's code in person to connect
//     again." in place of the composer in a direct chat where I may not send (F20, D15); else
//     null),
//   hasOlder, loadOlder() (onEndReached), loadingOlder,
//   popup ('menu' | 'people' | 'report' | 'leave' | 'remove' | 'block' | 'delete' | null),
//   closePopup(),
//   menu (group chat I am still in, else null: labels for the four MenuItems, muted (true:
//     the chat is muted now; pick the mute icon from it), viewProfile() (opens "People in this
//     chat", F14), toggleMute(), openReport(), openLeave(); error line or null),
//   directMenu (direct chat I am still in, else null (F14): DirectMenuVM, muted,
//     viewProfile(), toggleMute(), openRemove() (only when remove is set), openReport(),
//     openBlock(), openDelete(); error line or null),
//   people (ChatPersonVM[]: the rows of "People in this chat"), openPerson(href) (closes the
//     popup, then opens that profile),
//   leave ({ title, body, confirmLabel, cancelLabel, confirm(), pending, error }: the Leave
//     confirm popup; after leaving: back, or Inbox on Chats with no history),
//   deleteChat ({ title, body, confirmLabel, cancelLabel, confirm(), pending, error }: the
//     Delete chat confirm (F14); after deleting: Inbox on Chats, the chat gone from the list),
//   reportPerson ({ id, firstName } for the Report, Remove and Block popups),
//   onBlocked, onRemoved (direct chat: close the chat, Inbox on Chats; group chat: undefined,
//     the chat stays) }.
//   While open and focused it marks the chat read, so others see "Read 12:41".
// useOpenDirectChat()       { open(contactId, before?), pendingId, error, clearError() }
//                           (src/features/chat/open.ts).
// ────────────────────────────────────────────────────────────────────────────────────────
import {
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ChatHeaderProps, ComposerProps } from '@/components';
import { useSession } from '@/features/auth/session';
import { useNetworkQuery } from '@/features/network/queries';
import type { ChatDetail, ChatListItem, ConversationChannel, Message } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { newClientId } from '@/lib/ids';
import { nav, routes } from '@/lib/nav';
import { offlineKeys } from '@/lib/offlineQueue';
import { useIsOnline } from '@/lib/online';
import { queryKeys } from '@/lib/queryKeys';
import { useRealtimeState } from '@/lib/realtime';
import { isRouteId } from '@/lib/routes';

import {
  chatCopy,
  chatHeader,
  chatPeople,
  deleteChatCopy,
  directMenu,
  firstHelloLine,
  focusMember,
  groupMenu,
  threadItems,
  typingName,
  type ChatItemVM,
  type ChatPersonVM,
  type DirectMenuVM,
  type GroupMenuVM,
  type LocalMessage,
} from './model';
import type { SendMessageVariables } from './offline';

export { useOpenDirectChat } from './open';
export type { BubbleItemVM, ChatItemVM, ChatPersonVM, DirectMenuVM, GroupMenuVM, SystemItemVM } from './model';

const PAGE = 50;
const MAX_MESSAGE = 2000;
/** Hide someone's dots this long after their last typing signal (Bubble README). */
const TYPING_TIMEOUT_MS = 5000;
/** Send "typing" at most this often (Bubble README: one event per 2 s). */
const TYPING_THROTTLE_MS = 2000;
/** "Stopped typing" after this long without a keystroke. */
const TYPING_IDLE_MS = 3000;
/** All messages share one queue scope: queued messages are sent in the order they were written. */
const SEND_SCOPE = { id: 'send-message' };
/** A chat id that cannot exist reads as a chat I may not see. */
const NOT_ALLOWED = { code: 'not_allowed' } as const;

export type ChatModel = {
  status: 'loading' | 'ready' | 'unavailable' | 'error';
  error: string | null;
  /** Load the chat and its messages again ("Try again" after a failed load). */
  reload: () => void;
  headerProps: ChatHeaderProps;
  topLine: string | null;
  items: ChatItemVM[];
  retry: (retryKey: string | null) => void;
  typing: { name: string } | null;
  composerProps: ComposerProps | null;
  /** In place of the composer: a direct chat where I may not send (F20, D15). */
  notConnectedLine: string | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  offline: boolean;
  popup: 'menu' | 'people' | 'report' | 'leave' | 'remove' | 'block' | 'delete' | null;
  closePopup: () => void;
  menu:
    | (GroupMenuVM & {
        /** The chat is muted now (muteLabel then reads "Unmute"): pick the icon from this. */
        muted: boolean;
        viewProfile: () => void;
        toggleMute: () => void;
        openReport: () => void;
        openLeave: () => void;
        error: string | null;
      })
    | null;
  directMenu:
    | (DirectMenuVM & {
        muted: boolean;
        viewProfile: () => void;
        toggleMute: () => void;
        openRemove: () => void;
        openReport: () => void;
        openBlock: () => void;
        openDelete: () => void;
        error: string | null;
      })
    | null;
  people: ChatPersonVM[];
  openPerson: (href: string) => void;
  deleteChat: {
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel: string;
    confirm: () => void;
    pending: boolean;
    error: string | null;
  };
  leave: {
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel: string;
    confirm: () => void;
    pending: boolean;
    error: string | null;
  };
  reportPerson: { id: string; firstName: string } | null;
  /** Direct chat: after a block (Block confirm, or Done on "Report sent" with "Also block"). */
  onBlocked: (() => void) | undefined;
  /** Direct chat: after Remove from network. */
  onRemoved: (() => void) | undefined;
};

type Pages = InfiniteData<Message[], number | undefined>;

export function useChat(conversationId: string): ChatModel {
  const { userId } = useSession();
  const client = useQueryClient();
  const focused = useIsFocused();
  const online = useIsOnline();
  const realtime = useRealtimeState();
  const network = useNetworkQuery();

  // A chat id that is not a uuid is shown as unavailable, and nothing is asked of the server.
  const validId = isRouteId(conversationId);

  const detail = useQuery({
    queryKey: queryKeys.conversation(conversationId),
    queryFn: () => api.getChat(conversationId),
    enabled: validId,
  });

  const messages = useInfiniteQuery({
    queryKey: queryKeys.messages(conversationId),
    // `?? undefined`: the persisted cache restores the first page's param as null (JSON), and
    // before_id null would ask the server for id < null (400 22P02).
    queryFn: ({ pageParam }) => api.listMessages(conversationId, { before_id: pageParam ?? undefined, limit: PAGE }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last: Message[]) => (last.length === PAGE ? last[last.length - 1]?.id : undefined),
    // Without a live message channel, poll so the chat never depends on Realtime alone.
    refetchInterval: realtime.messages === 'live' ? false : 10000,
    enabled: validId,
  });

  // My messages that the server has not stored yet: queued (paused), sending, or failed.
  const localStates = useMutationState({
    filters: {
      mutationKey: offlineKeys.sendMessage,
      // A send the server refused (not_allowed: a block or a both-ways removal, D15) is never
      // shown: chat/offline.ts drops it and the composer gives way to notConnectedLine.
      predicate: (m) =>
        (m.state.variables as SendMessageVariables | undefined)?.conversation_id === conversationId &&
        (m.state.status === 'pending' || (m.state.status === 'error' && errorCode(m.state.error) !== 'not_allowed')),
    },
    select: (m) => {
      const v = m.state.variables as SendMessageVariables;
      return {
        clientId: v.client_id,
        body: v.body,
        sentAt: v.sent_at,
        status: m.state.status === 'error' ? 'failed' : 'pending',
      } satisfies LocalMessage;
    },
  });

  const send = useMutation<Message, unknown, SendMessageVariables>({
    mutationKey: offlineKeys.sendMessage,
    scope: SEND_SCOPE,
  });

  // ── Typing and read broadcasts on the chat's private channel ──────────────────────────
  const channel = useRef<ConversationChannel | null>(null);
  // Who is typing, and the newest stored message id when they started: a later message from
  // one of them hides their dots at once (derived below).
  const [typingState, setTypingState] = useState<{ ids: string[]; since: number }>({ ids: [], since: 0 });
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const newestId = useRef(0);
  // When my last "typing" went out (0: I am not typing). See onTyping below.
  const lastTypingSent = useRef(0);
  const isMember = detail.data ? !detail.data.me.left_at : false;

  // Join only while I am a member: a chat I left opens read only, with no channel (the server
  // refuses the join and sends nothing to a member who left).
  useEffect(() => {
    if (!isMember) return undefined;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const join = (attempt: number) => {
      if (closed) return;
      api.realtime
        .joinConversation(conversationId, {
          onTyping: (ids) => {
            setTypingState({ ids, since: newestId.current });
            if (typingTimer.current) clearTimeout(typingTimer.current);
            if (ids.length > 0) {
              typingTimer.current = setTimeout(() => setTypingState({ ids: [], since: 0 }), TYPING_TIMEOUT_MS);
            }
          },
          onRead: () => void client.invalidateQueries({ queryKey: queryKeys.conversation(conversationId) }),
        })
        .then((c) => {
          if (closed) void c.leave().catch(() => undefined);
          else channel.current = c;
        })
        .catch(() => {
          // Realtime not up yet (e.g. after a stack restart): try again, up to a minute.
          if (!closed && attempt < 6) retryTimer = setTimeout(() => join(attempt + 1), 10000);
        });
    };
    join(0);
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      const c = channel.current;
      channel.current = null;
      if (!c) return;
      // "Stopped typing" only if I was typing, then leave. set_typing can fail (offline, or
      // not_allowed once I left the chat): nothing to do then.
      const wasTyping = lastTypingSent.current !== 0;
      lastTypingSent.current = 0;
      void (wasTyping ? c.setTyping(false) : Promise.resolve())
        .catch(() => undefined)
        .then(() => c.leave())
        .catch(() => undefined);
    };
  }, [conversationId, isMember, client]);

  const serverMessages = useMemo(() => messages.data?.pages.flat() ?? [], [messages.data]);
  const newestOther = serverMessages.find((m) => m.sender_id && m.sender_id !== userId);
  useEffect(() => {
    newestId.current = serverMessages[0]?.id ?? 0;
  }, [serverMessages]);
  // A message from someone after they started typing hides their dots at once.
  const typingIds = typingState.ids.filter(
    (id) => !serverMessages.some((m) => m.id > typingState.since && m.sender_id === id),
  );

  // My typing signal: "typing" at most every 2 s while keys are pressed, "stopped" after 3 s idle.
  // set_typing can fail (offline, not_allowed after leaving): a missed signal expires by itself.
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTyping = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = null;
    if (lastTypingSent.current !== 0) {
      lastTypingSent.current = 0;
      void channel.current?.setTyping(false).catch(() => undefined);
    }
  }, []);
  const onTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current >= TYPING_THROTTLE_MS) {
      lastTypingSent.current = now;
      void channel.current?.setTyping(true).catch(() => undefined);
    }
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }, [stopTyping]);
  useEffect(() => () => stopTyping(), [stopTyping]);

  // ── Mark read while the chat is open and focused ───────────────────────────────────────
  useEffect(() => {
    if (!focused || !isMember) return undefined;
    const t = setTimeout(() => {
      api
        .markRead(conversationId)
        .then(() => {
          client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) =>
            list?.map((c) => (c.id === conversationId ? { ...c, unread: false } : c)),
          );
        })
        .catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [focused, isMember, conversationId, newestOther?.id, client]);

  // ── Composer ──────────────────────────────────────────────────────────────────────────
  const [draft, setDraft] = useState<string | null>(null);
  const d = detail.data;
  const focus = d ? focusMember(d) : undefined;
  const contact = d?.kind === 'direct' && focus ? network.data?.find((c) => c.id === focus.id) : undefined;
  const loaded = messages.data !== undefined;
  const empty = loaded && serverMessages.length === 0 && localStates.length === 0;
  const firstHello = d?.kind === 'direct' && empty;
  // Frame 18: a new direct chat with someone I met starts with "Hi Priya, great to meet you!".
  const prefill = firstHello && contact?.kind === 'met' && focus ? `Hi ${focus.first_name}, great to meet you!` : '';
  const value = draft ?? prefill;

  const sendText = (text: string) => {
    const body = tidy(text);
    if (!body || body.length > MAX_MESSAGE || !isMember) return;
    stopTyping();
    setDraft('');
    send.mutate({
      conversation_id: conversationId,
      body,
      client_id: newClientId(),
      sent_at: new Date().toISOString(),
    });
    haptics.light();
  };

  const retry = (retryKey: string | null) => {
    if (!retryKey) return;
    const cache = client.getMutationCache();
    const failed = cache.find({
      mutationKey: offlineKeys.sendMessage,
      predicate: (m) =>
        m.state.status === 'error' && (m.state.variables as SendMessageVariables | undefined)?.client_id === retryKey,
    });
    if (!failed) return;
    const variables = failed.state.variables as SendMessageVariables;
    cache.remove(failed);
    // Same client_id: if the first try did reach the server, the message is stored once.
    send.mutate(variables);
  };

  // ── Menu, mute, leave ─────────────────────────────────────────────────────────────────
  const [popup, setPopup] = useState<ChatModel['popup']>(null);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // A direct chat that ends (Block, Delete chat, Remove from network): Inbox on Chats (F14).
  const closeChat = () => nav.dismissTo(routes.inboxChats);

  const openProfile = () => {
    if (!focus) return;
    const relation = network.data?.find((c) => c.id === focus.id);
    const href =
      relation?.kind === 'met'
        ? routes.person(focus.id)
        : relation?.kind === 'introduced' || d?.kind === 'intro'
          ? routes.intro(focus.id)
          : routes.person(focus.id);
    setPopup(null);
    nav.push(href);
  };

  const items = useMemo(
    () =>
      threadItems({
        kind: d?.kind ?? 'direct',
        messages: serverMessages,
        local: localStates,
        myId: userId,
        members: d?.members ?? [],
      }),
    [d, serverMessages, localStates, userId],
  );

  const header = d ? chatHeader(d, { empty, contact }) : { title: '', subtitle: undefined, faces: [] };
  const typing = d ? typingName(typingIds, d.members) : null;

  // Either query failing ends the wait: the chat cannot show without both. A failed messages
  // load counts only while there are no messages to show. not_allowed wins over cached data
  // (I may no longer see this chat).
  const failure = !validId ? NOT_ALLOWED : detail.isError ? detail.error : messages.isError && !loaded ? messages.error : null;
  let status: ChatModel['status'] = 'loading';
  if (!validId || (detail.isError && errorCode(detail.error) === 'not_allowed')) status = 'unavailable';
  else if (d && loaded) status = 'ready';
  else if (failure) status = errorCode(failure) === 'not_allowed' ? 'unavailable' : 'error';

  // After I left (read only): no menu, since Mute, Report and Leave would fail there.
  const menuVM = d?.kind === 'intro' && focus && isMember ? groupMenu(focus, d.me.muted) : null;
  // Remove from network only while they are in my network (F20: met and introduced alike).
  const directVM = d?.kind === 'direct' && focus && isMember ? directMenu(focus, d.me.muted, Boolean(contact)) : null;
  const canSend = Boolean(d && isMember && d.can_send);

  const toggleMute = () => {
    if (!d) return;
    const muted = !d.me.muted;
    setMenuError(null);
    api
      .setMuted(conversationId, muted)
      .then(() => {
        client.setQueryData(queryKeys.conversation(conversationId), { ...d, me: { ...d.me, muted } });
        client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) =>
          list?.map((c) => (c.id === conversationId ? { ...c, muted } : c)),
        );
        setPopup(null);
      })
      .catch((e: unknown) => setMenuError(errorText(e, 'chat')));
  };

  return {
    status,
    error: status === 'error' || status === 'unavailable' ? errorText(failure, 'chat') : null,
    reload: () => {
      if (!validId) return;
      void detail.refetch();
      void messages.refetch();
    },
    headerProps: {
      title: header.title,
      subtitle: header.subtitle,
      faces: header.faces,
      onBack: () => nav.back(routes.inboxChats),
      ...(d?.kind === 'intro' ? { group: true, onPressTitle: () => setPopup('people') } : {}),
      // Only while they are in my network: else there is no profile to open (F14, F20).
      ...(d?.kind === 'direct' && contact ? { onPressTitle: openProfile } : {}),
      ...(menuVM || directVM ? { onMore: () => setPopup('menu') } : {}),
    },
    topLine: firstHello && focus ? firstHelloLine(focus.first_name, contact) : null,
    items,
    retry,
    typing: typing ? { name: typing } : null,
    composerProps:
      canSend
        ? {
            value,
            onChangeText: (text: string) => setDraft(text.slice(0, MAX_MESSAGE)),
            onSend: sendText,
            onTyping,
            autoFocus: Boolean(prefill),
          }
        : null,
    notConnectedLine: d?.kind === 'direct' && isMember && !d.can_send ? chatCopy.notConnected : null,
    hasOlder: Boolean(messages.hasNextPage),
    loadingOlder: messages.isFetchingNextPage,
    loadOlder: () => {
      if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
    },
    offline: !online,
    popup,
    closePopup: () => setPopup(null),
    menu: menuVM
      ? {
          ...menuVM,
          muted: Boolean(d?.me.muted),
          // F14: the group menu's "View Agrim's profile" opens "People in this chat".
          viewProfile: () => setPopup('people'),
          toggleMute,
          openReport: () => setPopup('report'),
          openLeave: () => setPopup('leave'),
          error: menuError,
        }
      : null,
    directMenu: directVM
      ? {
          ...directVM,
          muted: Boolean(d?.me.muted),
          viewProfile: openProfile,
          toggleMute,
          openRemove: () => setPopup('remove'),
          openReport: () => setPopup('report'),
          openBlock: () => setPopup('block'),
          openDelete: () => setPopup('delete'),
          error: menuError,
        }
      : null,
    people: d ? chatPeople(d.members) : [],
    openPerson: (href: string) => {
      setPopup(null);
      nav.push(href);
    },
    deleteChat: {
      ...deleteChatCopy(focus?.first_name ?? ''),
      confirmLabel: deleteChatCopy('').confirm,
      cancelLabel: deleteChatCopy('').cancel,
      pending: deleting,
      error: deleteError,
      confirm: () => {
        if (deleting) return;
        setDeleting(true);
        setDeleteError(null);
        stopTyping();
        api
          .deleteConversation(conversationId)
          .then(() => {
            haptics.warning();
            setPopup(null);
            client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) => list?.filter((c) => c.id !== conversationId));
            closeChat();
            // After the way out: the older messages must not show if the chat opens again.
            client.removeQueries({ queryKey: queryKeys.messages(conversationId), exact: true });
            client.removeQueries({ queryKey: queryKeys.conversation(conversationId), exact: true });
            void client.invalidateQueries({ queryKey: queryKeys.chats });
          })
          .catch((e: unknown) => setDeleteError(errorText(e, 'chat')))
          .finally(() => setDeleting(false));
      },
    },
    leave: {
      ...chatCopy.leaveConfirm,
      confirmLabel: chatCopy.leaveConfirm.confirm,
      cancelLabel: chatCopy.leaveConfirm.cancel,
      pending: leaving,
      error: leaveError,
      confirm: () => {
        if (leaving) return;
        setLeaving(true);
        setLeaveError(null);
        // "Stopped typing" while I am still a member: after leaving, set_typing is refused.
        stopTyping();
        api
          .leaveConversation(conversationId)
          .then(() => {
            haptics.warning();
            // Mark me as left: isMember turns false, so the channel effect leaves my private
            // channel and never joins it again (the chat reopens read only). The server sends
            // nothing to a member who left, so no other step is needed.
            client.setQueryData<ChatDetail>(queryKeys.conversation(conversationId), (old) =>
              old ? { ...old, can_send: false, me: { ...old.me, left_at: new Date().toISOString() } } : old,
            );
            void client.invalidateQueries({ queryKey: queryKeys.chats });
            void client.invalidateQueries({ queryKey: queryKeys.inbox });
            setPopup(null);
            nav.back(routes.inboxChats);
          })
          .catch((e: unknown) => setLeaveError(errorText(e, 'chat')))
          .finally(() => setLeaving(false));
      },
    },
    reportPerson: focus ? { id: focus.id, firstName: focus.first_name } : null,
    onBlocked: d?.kind === 'direct' ? closeChat : undefined,
    onRemoved: d?.kind === 'direct' ? closeChat : undefined,
  };
}

/** Pages type, exported for tests and the harness. */
export type MessagePagesData = Pages;
