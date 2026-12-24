import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { useAnyPopupOpen } from '@/components/openPopups';
import { useSession } from '@/features/auth/session';
import { useChatsQuery } from '@/features/chat/queries';
import { freshThanks, mayBeThanks } from '@/features/introduce/madeModel';
import { freshOfferMoments } from '@/features/introduce/offerModel';
import { useIntroductionsQuery, useOffersQuery } from '@/features/introduce/queries';
import { celebrate } from '@/features/meet/celebrate';
import { useActiveFocus } from '@/features/meet/useActiveFocus';
import type { ChatDetail, ChatListItem } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { caughtUpStore } from '@/lib/realtime';
import { useStore } from '@/lib/store';

import { useInboxQuery } from '../queries';
import { freshMoments, openAsks, tellsAll, type Moment } from './model';
import { markMomentSeen, momentStore, toldStore, watchAsks } from './store';

/** Everything I have not been told yet, a yes before a thank-you. */
function useFreshMoments() {
  const client = useQueryClient();
  const inbox = useInboxQuery();
  const chats = useChatsQuery();
  const offers = useOffersQuery();
  const made = useIntroductionsQuery();
  const { seen, watched } = useStore(momentStore);
  const caughtUp = useStore(caughtUpStore);
  // A list saved on the phone may be from before I read the news on another one.
  const current = (list: { isFetchedAfterMount: boolean; isFetching: boolean }) => list.isFetchedAfterMount || (caughtUp && !list.isFetching);
  const introductions = made.data?.introductions ?? [];
  const thanks = freshThanks({
    list: introductions,
    chats: chats.data,
    seen,
    readAt: (id) => {
      const chat = client.getQueryState<ChatDetail>(queryKeys.conversation(id));
      return chat?.data && chat.dataUpdatedAt >= chats.dataUpdatedAt ? chat.data.me.read_at : undefined;
    },
  });
  // Something newer came after a thank-you: the chat itself says how far I have read.
  const { ask } = thanks;
  useQuery({ queryKey: queryKeys.conversation(ask ?? ''), queryFn: () => api.getChat(ask ?? ''), enabled: ask !== null, staleTime: 0 });

  const moments = [
    ...freshMoments({ list: inbox.data ?? [], chats: chats.data, seen, watched }),
    // Two people introduced to each other, without an ask (features/introduce).
    ...(current(offers) ? freshOfferMoments({ list: offers.data ?? [], chats: chats.data, seen }) : []),
    ...(current(made) ? thanks.news : []),
  ];
  return { inbox, chats, offers, made, seen, moments, current: current(inbox) && current(chats) };
}

/**
 * The step on Network that says the same as a moment ("Sam introduced you to Priya") waits for it: it
 * is held back while the moment is on its way or on screen, and comes when that was closed without its
 * button. `chat`: the one the step leads to, or null.
 */
export function useMomentFirst(chat: string | null): boolean {
  const { inbox, chats, offers, seen, moments } = useFreshMoments();
  const told = useStore(toldStore);
  if (!chat) return false;
  if (told.includes(chat) || moments.some((m) => m.chat === chat)) return true;
  // The step is faster than the lists that the moment is read from.
  const known = chats.data?.find((c) => c.id === chat);
  return (!known || (known.unread && !seen.includes(chat))) && (chats.isFetching || inbox.isFetching || offers.isFetching);
}

export type MomentModel = {
  /** The one to show, or null. */
  moment: Moment | null;
  myFace: number;
  /** It is on screen now. */
  shown: () => void;
  /** The faces are joined, or the words lie there. */
  landed: () => void;
  open: () => void;
  close: () => void;
};

/**
 * The next one I have not been told about, one at a time, over any tab: also when the app was closed
 * when it came, since it is read from the lists and not from the notification. It waits for any other
 * popup to close, for the camera, and for App lock.
 */
export function useMoment(): MomentModel {
  const { profile } = useSession();
  const client = useQueryClient();
  const { inbox, chats, made, moments, current } = useFreshMoments();
  const path = usePathname();
  // The tabs, not a screen over them: a chat I am in tells me itself.
  const { active, since } = useActiveFocus();
  const here = active && path !== routes.scan;
  // Read since I came back, so what I read on another phone is no news.
  const settled = current && (chats.dataUpdatedAt >= since || !chats.isFetching);
  const list = inbox.data;

  useEffect(() => {
    if (list) watchAsks(openAsks(list));
  }, [list]);

  // A message from somebody I introduced may be a thank-you, and the list of those is from before it.
  const news = mayBeThanks(made.data?.introductions ?? [], chats.data ?? []);
  const older = made.dataUpdatedAt < chats.dataUpdatedAt;
  const looked = useRef('');
  useEffect(() => {
    if (news === looked.current) return;
    looked.current = news;
    if (news && older) void client.invalidateQueries({ queryKey: queryKeys.introductions });
  }, [news, older, client]);

  // Its turn comes when no other popup is open, and it keeps it until it is closed.
  const next = (here && settled && moments[0]) || null;
  const blocked = useAnyPopupOpen();
  const [moment, setMoment] = useState<Moment | null>(null);
  if (!moment && next && !blocked) setMoment(next);

  const chat = moment?.chat;
  const whole = moment !== null && tellsAll(moment, chats.data);
  return {
    moment,
    myFace: profile?.avatar ?? 0,
    shown: () => {
      if (!moment || !chat) return;
      // An app closed over it does not say it again; nor, once the chat is read, does another phone.
      markMomentSeen(moment.key);
      toldStore.set((all) => [...all, chat]);
      if (whole) {
        void api.markRead(chat).then(
          () => client.setQueryData<ChatListItem[]>(queryKeys.chats, (all) => all?.map((c) => (c.id === chat ? { ...c, unread: false } : c))),
          () => undefined,
        );
      }
    },
    landed: () => (moment?.kind === 'helped' || moment?.kind === 'thanked' ? haptics.success() : celebrate()),
    open: () => {
      setMoment(null);
      if (chat) nav.push(routes.chat(chat));
    },
    close: () => {
      setMoment(null);
      toldStore.set((all) => all.filter((id) => id !== chat));
    },
  };
}
