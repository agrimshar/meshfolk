// Inbox: what the screen shows, and the dot on its tab. The answers themselves are in
// useAnswers.ts, picking someone to introduce in usePick.ts, my own asks in useRequestPopup.ts and
// useSomeone.ts, what is over in usePastRequests.ts, a yes in moment/, chats in useChatsSegment.ts.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useInboxHasNew()   The dot on the Inbox tab (app/(tabs)/_layout.tsx). Never a count.
// useInbox()         { title, segments (for <SegmentedControl>: Chats, then Requests; the dot sits
//                    only on the one not shown), segment ('requests' | 'chats' | null while the
//                    first load runs), setSegment, segmentsLabel, offline (the banner's line or
//                    null), notice (a queued answer failed, or an open answer's request went away;
//                    or null), dismissNotice(), requests (below), popup, closePopup() }.
//                    Back from a screen over Inbox (a chat, picking someone) the segment is the one
//                    left. Else it is chosen each time Inbox gains focus, and once more when that
//                    visit's fetch comes back; a press holds for the visit; a ?segment= link holds
//                    once and is then taken off the route. Both lists are fetched at every visit.
// requests           { status, error, retry(), empty ({ title, body, action } or null), needsAnswer
//                    ({ label, card (spread into <RequestCard>), rows } or null), openRow(id) (a
//                    folded row opens as the card), asked and introduced ({ label, rows } or null),
//                    openAsked(row) (after a yes the chat, else the popup), askElse(id),
//                    keepLooking, addSomeone(id),
//                    past ({ label, open() } or null) }.
// popup              'help' | 'pass' | 'notNow' | 'request', each with its requestId, and 'menu' (More on
//                    a card: people), 'report' and 'block' (person): AnswerPopups. openPopup(popup)
//                    goes from the menu to one of them.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { RequestCardProps, Segment as SegmentItem } from '@/components';
import { useSession } from '@/features/auth/session';
import { chatCopy } from '@/features/chat/model';
import { useChatsQuery } from '@/features/chat/queries';
import { useOfferSummary } from '@/features/introduce/queries';
import { useNetworkQuery } from '@/features/network/queries';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { offlineKeys } from '@/lib/offlineQueue';
import { useIsOnline } from '@/lib/online';
import { useStore } from '@/lib/store';

import {
  cardPeople,
  chooseSegment,
  deadlines,
  inboxCopy,
  inboxDots,
  sectionRequests,
  startVisit,
  type AskedRowVM,
  type CardPerson,
  type CardVM,
  type CompactRowVM,
  type IntroducedRowVM,
  type Segment,
  type SegmentChoice,
} from './model';
import type { RespondVariables } from './offline';
import { closedNoticeStore, isAnswerMutation, useFailedAnswers, useInboxQuery, usePastQuery, usePendingAnswers, usePeopleReady } from './queries';
import { useClock } from './useClock';
import { useKeepLooking } from './useKeepLooking';

export type { AskedRowVM, CompactRowVM, IntroducedRowVM, Segment } from './model';

/** The dot on the Inbox tab: something needs an answer, or a chat has an unread message. */
export function useInboxHasNew(): boolean {
  const inbox = useInboxQuery();
  const chats = useChatsQuery();
  const pending = usePendingAnswers();
  const offers = useOfferSummary();
  return inboxDots(inbox.data, chats.data, pending).any || offers.needsAnswer;
}

export type InboxPopup =
  | { kind: 'help' | 'pass' | 'notNow' | 'request'; requestId: string }
  | { kind: 'menu'; requestId: string; people: CardPerson[] }
  | { kind: 'report' | 'block'; requestId: string; person: CardPerson };

export type InboxModel = {
  title: string;
  segmentsLabel: string;
  segments: SegmentItem<Segment>[];
  segment: Segment | null;
  setSegment: (segment: Segment) => void;
  offline: string | null;
  notice: string | null;
  dismissNotice: () => void;
  requests: {
    status: 'loading' | 'error' | 'ready';
    error: string | null;
    retry: () => void;
    empty: { title: string; body: string; action: { label: string; onPress: () => void } } | null;
    needsAnswer: { label: string; card: RequestCardProps; rows: CompactRowVM[] } | null;
    openRow: (id: string) => void;
    asked: { label: string; rows: AskedRowVM[] } | null;
    openAsked: (row: AskedRowVM) => void;
    askElse: (id: string) => void;
    /** Null until the server can keep an ask. */
    keepLooking: ((id: string) => void) | null;
    introduced: { label: string; rows: IntroducedRowVM[] } | null;
    addSomeone: (id: string) => void;
    past: { label: string; open: () => void } | null;
  };
  popup: InboxPopup | null;
  openPopup: (popup: InboxPopup) => void;
  closePopup: () => void;
};

/**
 * Inbox's own view state: the focus, the visit count, the segment choice, the link in use, and
 * whether the tab stayed the same when focus was lost (a screen opened over it).
 */
type InboxView = { focused: boolean; visit: number; choice: SegmentChoice | null; usedLink: string | null; stayed: boolean };
const NO_VIEW: InboxView = { focused: false, visit: 0, choice: null, usedLink: null, stayed: false };

export function useInbox(): InboxModel {
  const { status: session } = useSession();
  const client = useQueryClient();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ segment?: string; at?: string }>();
  const inbox = useInboxQuery();
  const past = usePastQuery();
  const chats = useChatsQuery();
  const network = useNetworkQuery();
  const pending = usePendingAnswers();
  const offers = useOfferSummary();
  const failed = useFailedAnswers();
  const online = useIsOnline();
  const keepLooking = useKeepLooking();
  const times = useMemo(() => deadlines(inbox.data ?? []), [inbox.data]);
  const { refetch: refetchInbox } = inbox;
  const now = useClock(times, refetchInbox);
  const [view, setView] = useState<InboxView>(NO_VIEW);
  // The visit whose own Inbox fetch has come back (see `fresh` in chooseSegment).
  const [freshVisit, setFreshVisit] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [popup, setPopup] = useState<InboxPopup | null>(null);
  const sayYes = useSayYes();

  // Which segment shows: chooseSegment (model.ts). A visit starts each time Inbox gains
  // focus. A ?segment= link (after "Send to Sam") is used once and then removed from the
  // route, so the tab does not keep it; its `at` makes a repeat link new. Set while
  // rendering (React's "adjust state on a change" pattern).
  const linkSegment = params.segment === 'requests' || params.segment === 'chats' ? params.segment : null;
  const link = linkSegment ? `${linkSegment}|${params.at ?? ''}` : null;
  let next = view;
  if (focused && !next.focused) {
    const started = next.visit + 1;
    next = { ...next, focused, visit: started, choice: startVisit(next.choice, started, next.stayed) };
  } else if (!focused && next.focused) next = { ...next, focused };
  if (!link && next.usedLink) next = { ...next, usedLink: null };
  if (focused) {
    const newLink = link !== null && link !== next.usedLink;
    const choice = chooseSegment(next.choice, {
      visit: next.visit,
      link: newLink ? linkSegment : null,
      needsAnswer: inbox.data && offers.settled ? inboxDots(inbox.data, [], pending).requests || offers.needsAnswer : null,
      failed: !inbox.data && inbox.isError,
      fresh: freshVisit === next.visit,
    });
    if (choice !== next.choice) next = { ...next, choice };
    if (newLink) next = { ...next, usedLink: link };
  }
  if (next !== view) setView(next);
  const chosen: Segment | null = next.choice?.segment ?? null;

  // Each visit fetches Requests and Chats again, whatever their age (a block or a closed
  // request reaches nobody as an event). The cached lists stay on screen meanwhile; a fetch
  // already running is joined. When Requests comes back, the segment is chosen once more.
  const visit = view.visit;
  const { refetch: refetchChats } = chats;
  useEffect(() => {
    if (!focused || session !== 'ready') return undefined;
    let live = true;
    void refetchChats({ cancelRefetch: false });
    void refetchInbox({ cancelRefetch: false }).then((r) => {
      if (live && r.status === 'success') setFreshVisit(visit);
    });
    return () => {
      live = false;
    };
  }, [focused, visit, session, refetchInbox, refetchChats]);

  useFocusEffect(
    useCallback(
      () => () => {
        const tabs = navigation.getParent()?.getState();
        const stayed = tabs?.routes[tabs.index]?.name === 'inbox';
        setView((v) => (v.stayed === stayed ? v : { ...v, stayed }));
      },
      [navigation],
    ),
  );

  // The link was used: take it off the route.
  const usedLink = view.usedLink;
  useEffect(() => {
    if (usedLink && usedLink === link) navigation.setParams({ segment: undefined, at: undefined } as never);
  }, [usedLink, link, navigation]);

  const sections = useMemo(
    () => sectionRequests(inbox.data ?? [], { pending, expandedId, now, online }),
    [inbox.data, pending, expandedId, now, online],
  );
  const dots = inboxDots(inbox.data, chats.data, pending);
  const card = sections.needsAnswer?.card;
  usePeopleReady(focused && card?.role === 'mutual' ? card.id : null);
  const segment = chosen;
  const segments: SegmentItem<Segment>[] = [
    { key: 'chats', label: inboxCopy.chats, dot: segment !== 'chats' && dots.chats },
    { key: 'requests', label: inboxCopy.requests, dot: segment !== 'requests' && (dots.requests || offers.needsAnswer) },
  ];

  const requestsStatus = inbox.data ? 'ready' : inbox.isError ? 'error' : 'loading';
  const lastFailure = failed.length > 0 ? failed[failed.length - 1] : null;
  const closedNotice = useStore(closedNoticeStore);
  const hasPast = (past.data?.length ?? 0) + sections.handled.length > 0;
  const hasMet = (network.data ?? []).some((c) => c.kind === 'met');
  const empty = inboxCopy.empty[hasMet ? 'some' : 'none'];

  return {
    title: inboxCopy.title,
    segmentsLabel: inboxCopy.segmentsLabel,
    segments,
    segment,
    // A press wins for the rest of this visit.
    setSegment: (pick) => setView((v) => ({ ...v, choice: { visit: v.visit, segment: pick, by: 'press' } })),
    offline: online ? null : segment === 'chats' ? chatCopy.offline : inboxCopy.offline,
    notice: lastFailure ? errorText(lastFailure, 'answer') : closedNotice,
    dismissNotice: () => {
      closedNoticeStore.set(null);
      const cache = client.getMutationCache();
      cache.findAll({ predicate: (m) => isAnswerMutation(m) && m.state.status === 'error' }).forEach((m) => cache.remove(m));
    },
    requests: {
      status: requestsStatus,
      error: requestsStatus === 'error' ? errorText(inbox.error, 'load') : null,
      retry: () => {
        void inbox.refetch();
        void past.refetch();
      },
      empty:
        requestsStatus === 'ready' && sections.empty && !offers.any
          ? {
              title: empty.title,
              body: empty.body,
              action: { label: empty.action, onPress: () => nav.push(hasMet ? routes.askSomeone : routes.meet) },
            }
          : null,
      needsAnswer: sections.needsAnswer
        ? {
            label: inboxCopy.needsAnswer,
            card: cardProps(sections.needsAnswer.card, { sayYes, open: setPopup }),
            rows: sections.needsAnswer.rows,
          }
        : null,
      openRow: setExpandedId,
      asked: sections.asked.length > 0 ? { label: inboxCopy.asked, rows: sections.asked } : null,
      openAsked: (row) => {
        if (row.href) nav.push(row.href);
        else setPopup({ kind: 'request', requestId: row.id });
      },
      askElse: (id) => nav.push(routes.askSomeoneElse(id)),
      keepLooking,
      introduced: sections.introduced.length > 0 ? { label: inboxCopy.introduced, rows: sections.introduced } : null,
      addSomeone: (id) => nav.push(routes.pick(id)),
      past: hasPast ? { label: inboxCopy.pastRequests, open: () => nav.push(routes.pastRequests) } : null,
    },
    popup,
    openPopup: setPopup,
    closePopup: () => setPopup(null),
  };
}

/** "Meet Agrim": no confirm. The moment tells what opened, and leads to the chat (moment/useMoment.ts). */
function useSayYes(): (requestId: string) => void {
  const respond = useMutation<{ conversation_id: string | null }, unknown, RespondVariables>({
    mutationKey: offlineKeys.respondToIntro,
  });
  // The card spins a moment after the press: a second press in between is not a second answer.
  const sending = useRef<string | null>(null);
  return (requestId) => {
    if (sending.current === requestId) return;
    sending.current = requestId;
    void respond
      .mutateAsync({ request_id: requestId, accept: true })
      // The Inbox notice says why (useFailedAnswers).
      .catch(() => undefined)
      .finally(() => {
        sending.current = null;
      });
  };
}

function cardProps(
  card: CardVM,
  actions: { sayYes: (requestId: string) => void; open: (popup: InboxPopup) => void },
): RequestCardProps {
  const open = (kind: 'help' | 'pass' | 'notNow') => () => actions.open({ kind, requestId: card.id });
  const onMore = () => actions.open({ kind: 'menu', requestId: card.id, people: cardPeople(card) });
  if (card.role === 'target') {
    return { ...card, onMore, onMeet: () => actions.sayYes(card.id), onNotNow: open('notNow') };
  }
  return { ...card, onMore, onIntroduce: () => nav.push(routes.pick(card.id)), onHelp: open('help'), onPass: open('pass') };
}
