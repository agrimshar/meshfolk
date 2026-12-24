import { useIsFocused, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';

import { useAnyPopupOpen } from '@/components/openPopups';
import { useSession } from '@/features/auth/session';
import { useChatsQuery } from '@/features/chat/queries';
import { freshOfferMoments } from '@/features/introduce/offerModel';
import { useOffersQuery } from '@/features/introduce/queries';
import { nav, routes } from '@/lib/nav';
import { useStore } from '@/lib/store';

import { useInboxQuery } from '../queries';
import { freshMoments, openAsks, type Moment } from './model';
import { markMomentSeen, momentStore, watchAsks } from './store';

export type MomentModel = {
  /** The one to show, or null. */
  moment: Moment | null;
  myFace: number;
  open: () => void;
  close: () => void;
};

/**
 * The next yes I have not been told about, one at a time, over any tab: also when the app was
 * closed when it came, since it is read from the lists and not from the notification. It waits for
 * any other popup to close, and for the camera.
 */
export function useMoment(): MomentModel {
  const { profile } = useSession();
  const inbox = useInboxQuery();
  const chats = useChatsQuery();
  const offers = useOffersQuery();
  const memory = useStore(momentStore);
  const path = usePathname();
  // The tabs, not a screen over them: a chat I am in tells me itself.
  const here = useIsFocused() && path !== routes.scan;
  const list = inbox.data;

  useEffect(() => {
    if (list) watchAsks(openAsks(list));
  }, [list]);

  // Both lists at least as new as the start of this session, so a yes read on another phone is no news.
  const settled = inbox.isFetchedAfterMount && chats.isFetchedAfterMount && !chats.isFetching;
  const fresh = list && here && settled ? freshMoments({ list, chats: chats.data, ...memory }) : [];
  // Two people introduced to each other, without an ask (features/introduce).
  const introduced = here && settled && offers.isFetchedAfterMount ? freshOfferMoments({ list: offers.data ?? [], chats: chats.data, seen: memory.seen }) : [];
  const next = fresh[0] ?? introduced[0] ?? null;
  // Its turn comes when no other popup is open, and it keeps it until it is closed.
  const blocked = useAnyPopupOpen();
  const [shown, setShown] = useState<Moment | null>(null);
  if (!shown && next && !blocked) setShown(next);

  // Told once it is on screen: an app closed over it does not say it again.
  const key = shown?.key;
  useEffect(() => {
    if (key) markMomentSeen(key);
  }, [key]);

  const done = () => setShown(null);
  return {
    moment: shown,
    myFace: profile?.avatar ?? 0,
    open: () => {
      done();
      if (shown) nav.push(shown.href);
    },
    close: done,
  };
}
