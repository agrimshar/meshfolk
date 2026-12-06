// Inbox: Requests and Chats segments, the answer popups, Past requests, the dots.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useInboxHasNew()        The dot on the Inbox tab (app/(tabs)/_layout.tsx). Never a count.
// useInbox()              Inbox (21 to 32, 37, 50, 56, 58, 64). {
//                           title "Inbox", segments (pass to <SegmentedControl segments>; the
//                           dot sits only on the segment not shown), segment ('requests' |
//                           'chats' | null while the first load runs: render nothing below
//                           the control; a failed first load picks 'requests', whose status
//                           is then 'error'. Chosen again each time Inbox gains focus, and
//                           once more when that visit's fetch comes back; a press holds for
//                           the visit; a ?segment= link holds once and is then taken off the
//                           route), setSegment, segmentsLabel,
//                           offline (the banner line, or null; <Banner icon={icons.offline}>
//                           16px under the segments),
//                           notice ("This request has closed.": a queued answer failed, or
//                           an open answer popup's request went away without my answer
//                           from it; or null),
//                           dismissNotice(),
//                           requests: { status, error (line or null), retry() (refetch:
//                             the "Try again" under the error), empty ({ title, body } for <EmptyState
//                             scene="airplane"> or null), needsAnswer ({ label "Needs an
//                             answer", cardProps (spread into <RequestCard>), noCandidates
//                             (line under the mutual's card when nobody fits, or null), rows
//                             (compact rows: PersonRow with Avatar face, title, subtitle,
//                             chevron) } or null), openRow(id) (a compact row opens as the
//                             full card), mine ({ label "Your requests", rows: MyRequestRowVM
//                             with a <StatusPill status> } or null), openMine(row) (accepted:
//                             the group chat; otherwise nothing), pastLink ({ label "Past
//                             requests", open() } or null) },
//                           chats: { status, error, retry(), empty ({ title, body } for <EmptyState
//                             scene="coffee"> or null), rows (ChatRowVM: one face -> Avatar,
//                             two -> AvatarStack; title; subtitle; chevron), open(row) },
//                           popup (which answer popup is open, or null), closePopup() }.
//                         Requests and Chats are fetched again each time Inbox gains focus;
//                         the cached lists show meanwhile.
//                         Popups: popup.kind 'vouch' -> <VouchConfirmPopup> with
//                         useVouchConfirm; 'pass' -> usePassConfirm; 'ignore' -> useIgnoreConfirm.
//                         Each answer popup calls its onClose() by itself if its request goes
//                         away while open (then the notice above shows, unless the person
//                         answered it in that popup).
// useVouchConfirm({ requestId, candidateId, onClose })
//                         Vouch: confirm (23). { title, body, note, setNote, drafted (Field
//                         variant "draft" while true), fieldLabel, confirmLabel "Vouch for
//                         Agrim", cancelLabel "Not yet", canConfirm, confirm() }. Confirm gets
//                         the light haptic (ConfirmPopup confirmHaptic). Queues offline.
// usePassConfirm({ requestId, onClose })     Pass confirm. { title, body, confirmLabel "Pass",
//                         cancelLabel "Not yet", confirm() }.
// useIgnoreConfirm({ requestId, onClose })   Ignore: confirm (25). Same shape.
// usePastRequests()       Past requests (46). { title, caption, backLabel, back(), status,
//                         error (line or null), retry(), sections ({ key, label "November",
//                         rows: PastRowVM with a <StatusPill> }[]), empty (line or null),
//                         open(row) }.
// ────────────────────────────────────────────────────────────────────────────────────────
import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { RequestCardProps, Segment as SegmentItem } from '@/components';
import { useChatsQuery } from '@/features/chat/queries';
import { chatRow, type ChatRowVM } from '@/features/chat/model';
import { useSession } from '@/features/auth/session';
import { aiStaleTime, aiText, withAiCap } from '@/lib/ai';
import { api } from '@/lib/backend';
import { REQUEST_CLOSED_LINE, errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { offlineKeys } from '@/lib/offlineQueue';
import { useIsOnline } from '@/lib/online';
import { queryKeys } from '@/lib/queryKeys';
import { useStore } from '@/lib/store';

import {
  answerPopupStep,
  candidateRows,
  chooseSegment,
  ignoreConfirmCopy,
  inboxCopy,
  inboxDots,
  passConfirmCopy,
  pastSections,
  sectionRequests,
  vouchConfirmCopy,
  fallbackVouchNote,
  type CompactRowVM,
  type MyRequestRowVM,
  type PastRowVM,
  type PastSection,
  type Segment,
  type SegmentChoice,
} from './model';
import type { PassVariables, RespondVariables, VouchVariables } from './offline';
import {
  closedNoticeStore,
  inboxCardOnScreenStore,
  isAnswerMutation,
  useFailedAnswers,
  useInboxQuery,
  usePastQuery,
  usePendingAnswers,
} from './queries';

export type { ChatRowVM } from '@/features/chat/model';
export type { CompactRowVM, MyRequestRowVM, PastRowVM, PastSection, Segment } from './model';

/** The dot on the Inbox tab: something needs an answer, or a chat has an unread message. */
export function useInboxHasNew(): boolean {
  const inbox = useInboxQuery();
  const chats = useChatsQuery();
  const pending = usePendingAnswers();
  return inboxDots(inbox.data, chats.data, pending).any;
}

export type InboxPopup =
  | { kind: 'vouch'; requestId: string; candidateId: string }
  | { kind: 'pass'; requestId: string }
  | { kind: 'ignore'; requestId: string };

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
    empty: { title: string; body: string } | null;
    needsAnswer: {
      label: string;
      cardProps: RequestCardProps;
      noCandidates: string | null;
      rows: CompactRowVM[];
    } | null;
    openRow: (id: string) => void;
    mine: { label: string; rows: MyRequestRowVM[] } | null;
    openMine: (row: MyRequestRowVM) => void;
    pastLink: { label: string; open: () => void } | null;
  };
  chats: {
    status: 'loading' | 'error' | 'ready';
    error: string | null;
    retry: () => void;
    empty: { title: string; body: string } | null;
    rows: ChatRowVM[];
    open: (row: ChatRowVM) => void;
  };
  popup: InboxPopup | null;
  closePopup: () => void;
};

/** Inbox's own view state: the focus, the visit count, the segment choice, the link in use. */
type InboxView = { focused: boolean; visit: number; choice: SegmentChoice | null; usedLink: string | null };
const NO_VIEW: InboxView = { focused: false, visit: 0, choice: null, usedLink: null };

function useNow(intervalMs = 30000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function useInbox(): InboxModel {
  const { userId, status: session } = useSession();
  const client = useQueryClient();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ segment?: string; at?: string }>();
  const inbox = useInboxQuery();
  const past = usePastQuery();
  const chats = useChatsQuery();
  const pending = usePendingAnswers();
  const failed = useFailedAnswers();
  const online = useIsOnline();
  const now = useNow();
  const [view, setView] = useState<InboxView>(NO_VIEW);
  // The visit whose own Inbox fetch has come back (see `fresh` in chooseSegment).
  const [freshVisit, setFreshVisit] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [popup, setPopup] = useState<InboxPopup | null>(null);
  const respond = useMutation<{ conversation_id: string | null }, unknown, RespondVariables>({
    mutationKey: offlineKeys.respondToIntro,
  });

  // Which segment shows: chooseSegment (model.ts). A visit starts each time Inbox gains
  // focus. A ?segment= link (after "Send to Sam") is used once and then removed from the
  // route, so the tab does not keep it; its `at` makes a repeat link new. Set while
  // rendering (React's "adjust state on a change" pattern).
  const linkSegment = params.segment === 'requests' || params.segment === 'chats' ? params.segment : null;
  const link = linkSegment ? `${linkSegment}|${params.at ?? ''}` : null;
  let next = view;
  if (focused !== next.focused) next = { ...next, focused, visit: focused ? next.visit + 1 : next.visit };
  if (!link && next.usedLink) next = { ...next, usedLink: null };
  if (focused) {
    const newLink = link !== null && link !== next.usedLink;
    const choice = chooseSegment(next.choice, {
      visit: next.visit,
      link: newLink ? linkSegment : null,
      needsAnswer: inbox.data ? inboxDots(inbox.data, [], pending).requests : null,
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
  const { refetch: refetchInbox } = inbox;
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

  // The link was used: take it off the route.
  const usedLink = view.usedLink;
  useEffect(() => {
    if (usedLink && usedLink === link) navigation.setParams({ segment: undefined, at: undefined } as never);
  }, [usedLink, link, navigation]);

  const sections = useMemo(
    () => sectionRequests(inbox.data ?? [], { pending, expandedId, now }),
    [inbox.data, pending, expandedId, now],
  );
  const card = sections.needsAnswer?.card;
  const candidates = useQuery({
    queryKey: queryKeys.vouchCandidates(card?.id ?? 'none'),
    queryFn: () => api.getVouchCandidates(card!.id),
    enabled: card?.role === 'mutual',
  });

  const dots = inboxDots(inbox.data, chats.data, pending);
  const segment = chosen;
  const segments: SegmentItem<Segment>[] = [
    { key: 'requests', label: inboxCopy.requests, dot: segment !== 'requests' && dots.requests },
    { key: 'chats', label: inboxCopy.chats, dot: segment !== 'chats' && dots.chats },
  ];

  let cardProps: RequestCardProps | null = null;
  let noCandidates: string | null = null;
  if (card?.role === 'target') {
    cardProps = {
      role: 'target',
      mutual: card.mutual,
      requester: card.requester,
      ask: card.ask,
      note: card.note,
      sentAgo: card.sentAgo,
      pending: card.pending,
      onAccept: () => {
        const wasOnline = onlineManager.isOnline();
        respond.mutate(
          { request_id: card.id, accept: true },
          {
            // Online, Accept opens the group chat (24 -> 26). A queued Accept does not
            // navigate when it is sent later; the chat appears in Chats with a dot.
            onSuccess: (data) => {
              if (wasOnline && data.conversation_id) nav.push(routes.chat(data.conversation_id));
            },
          },
        );
      },
      onIgnore: () => setPopup({ kind: 'ignore', requestId: card.id }),
    };
  } else if (card?.role === 'mutual') {
    const list = candidates.data ? candidateRows(candidates.data) : [];
    noCandidates = candidates.data && list.length === 0 ? inboxCopy.noCandidates : null;
    cardProps = {
      role: 'mutual',
      requester: card.requester,
      ask: card.ask,
      candidates: list,
      onVouch: (candidateId) => setPopup({ kind: 'vouch', requestId: card.id, candidateId }),
      onPass: () => setPopup({ kind: 'pass', requestId: card.id }),
    };
  }

  const pastCount = (past.data?.length ?? 0) + sections.handled.length;
  const requestsStatus = inbox.data ? 'ready' : inbox.isError ? 'error' : 'loading';
  const chatsStatus = chats.data ? 'ready' : chats.isError ? 'error' : 'loading';
  const chatRows = useMemo(() => (chats.data ?? []).map((c) => chatRow(c, userId)), [chats.data, userId]);
  const lastFailure = failed.length > 0 ? failed[failed.length - 1] : null;
  const closedNotice = useStore(closedNoticeStore);

  // The Inbox tip shows only while a card that needs my answer is on screen.
  const cardOnScreen = focused && segment === 'requests' && Boolean(sections.needsAnswer && cardProps);
  useEffect(() => {
    inboxCardOnScreenStore.set(cardOnScreen);
  }, [cardOnScreen]);
  useEffect(() => () => inboxCardOnScreenStore.set(false), []);

  return {
    title: inboxCopy.title,
    segmentsLabel: inboxCopy.segmentsLabel,
    segments,
    segment,
    // A press wins for the rest of this visit.
    setSegment: (pick) =>
      setView((v) => ({ ...v, choice: { visit: v.visit, segment: pick, by: 'press' } })),
    offline: online ? null : inboxCopy.offline,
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
      empty: requestsStatus === 'ready' && sections.empty ? inboxCopy.emptyRequests : null,
      needsAnswer:
        sections.needsAnswer && cardProps
          ? { label: inboxCopy.needsAnswer, cardProps, noCandidates, rows: sections.needsAnswer.rows }
          : null,
      openRow: (id) => setExpandedId(id),
      mine: sections.mine.length > 0 ? { label: inboxCopy.yourRequests, rows: sections.mine } : null,
      openMine: (row) => {
        if (row.href) nav.push(row.href);
      },
      pastLink: pastCount > 0 ? { label: inboxCopy.pastRequests, open: () => nav.push(routes.pastRequests) } : null,
    },
    chats: {
      status: chatsStatus,
      error: chatsStatus === 'error' ? errorText(chats.error, 'load') : null,
      retry: () => void chats.refetch(),
      empty: chatsStatus === 'ready' && chatRows.length === 0 ? inboxCopy.emptyChats : null,
      rows: chatRows,
      open: (row) => nav.push(row.href),
    },
    popup,
    closePopup: () => setPopup(null),
  };
}

/**
 * The request an answer popup is about. If it goes away while the popup is open, the popup
 * closes itself; the Inbox says "This request has closed." only if it went away without my
 * answer from this popup (answerPopupStep in model.ts). Call `answered()` before sending the
 * answer. The last known request keeps the popup's words whole until it closes.
 */
function useOpenRequest(requestId: string, onClose: () => void) {
  const inbox = useInboxQuery();
  const current = inbox.data?.find((r) => r.id === requestId);
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const [answeredHere, setAnsweredHere] = useState(false);
  const step = answerPopupStep({ loaded: inbox.data !== undefined, status: current?.status ?? null, answeredHere });
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (step === 'stay') return;
    if (step === 'closeAndTell') closedNoticeStore.set(REQUEST_CLOSED_LINE);
    close.current();
  }, [step]);
  return { request: current ?? last, answered: () => setAnsweredHere(true) };
}

export type VouchConfirmModel = {
  title: string;
  body: string;
  note: string;
  setNote: (value: string) => void;
  drafted: boolean;
  fieldLabel: string;
  confirmLabel: string;
  cancelLabel: string;
  canConfirm: boolean;
  confirm: () => void;
};

const MAX_NOTE = 500;

/**
 * Vouch: confirm (23). The note appears at once (a plain fallback) and the AI draft replaces
 * it if it comes within 4 s and the person has not typed. The note cannot be empty: the
 * server requires 1 to 500 characters (it becomes the group chat's first message).
 */
export function useVouchConfirm(args: { requestId: string; candidateId: string; onClose: () => void }): VouchConfirmModel {
  const { request, answered } = useOpenRequest(args.requestId, args.onClose);
  const candidatesQuery = useQuery({
    queryKey: queryKeys.vouchCandidates(args.requestId),
    queryFn: () => api.getVouchCandidates(args.requestId),
    // The Inbox loaded them for the card; this only reads them.
    enabled: false,
  });
  const candidate = candidatesQuery.data?.find((c) => c.id === args.candidateId);
  const requester = request?.requester.first_name ?? '';
  const target = candidate?.first_name ?? '';
  const copy = vouchConfirmCopy(requester, target);
  const draftKey = `${args.requestId}|${args.candidateId}`;
  const [typed, setTyped] = useState<{ key: string; text: string } | null>(null);
  const vouch = useMutation<void, unknown, VouchVariables>({ mutationKey: offlineKeys.submitVouch });

  const ai = useQuery({
    queryKey: queryKeys.vouchDraft(args.requestId, args.candidateId),
    queryFn: () =>
      withAiCap(() =>
        api.ai.draftVouch({ ask: request?.message ?? '', requester_first_name: requester, target_first_name: target }),
      ),
    enabled: Boolean(request && candidate),
    staleTime: aiStaleTime,
    retry: false,
  });

  const mine = typed && typed.key === draftKey ? typed.text : null;
  const note = mine ?? aiText(ai.data) ?? (request && candidate ? fallbackVouchNote(requester, target) : '');
  const drafted = mine === null;
  const body = tidy(note);
  return {
    title: copy.title,
    body: copy.body,
    note,
    setNote: (value) => setTyped({ key: draftKey, text: value.slice(0, MAX_NOTE) }),
    drafted,
    fieldLabel: copy.fieldLabel,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    canConfirm: Boolean(request && candidate) && body.length > 0,
    confirm: () => {
      if (!request || !candidate || !body) return;
      answered();
      vouch.mutate({ request_id: request.id, target_id: candidate.id, note: body });
      args.onClose();
    },
  };
}

export type ConfirmModel = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  confirm: () => void;
};

/** Pass (mutual): closes the request; queues offline. */
export function usePassConfirm(args: { requestId: string; onClose: () => void }): ConfirmModel {
  const { request, answered } = useOpenRequest(args.requestId, args.onClose);
  const pass = useMutation<void, unknown, PassVariables>({ mutationKey: offlineKeys.passOnRequest });
  const copy = passConfirmCopy(request?.requester.first_name ?? '');
  return {
    title: copy.title,
    body: copy.body,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    confirm: () => {
      answered();
      pass.mutate({ request_id: args.requestId });
      args.onClose();
    },
  };
}

/** Ignore (target): closes the request; queues offline. */
export function useIgnoreConfirm(args: { requestId: string; onClose: () => void }): ConfirmModel {
  const { request, answered } = useOpenRequest(args.requestId, args.onClose);
  const respond = useMutation<{ conversation_id: string | null }, unknown, RespondVariables>({
    mutationKey: offlineKeys.respondToIntro,
  });
  const copy = ignoreConfirmCopy(request?.requester.first_name ?? '', request?.mutual.first_name ?? '');
  return {
    title: copy.title,
    body: copy.body,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    confirm: () => {
      answered();
      respond.mutate({ request_id: args.requestId, accept: false });
      args.onClose();
    },
  };
}

export type PastRequestsModel = {
  title: string;
  caption: string;
  backLabel: string;
  back: () => void;
  status: 'loading' | 'error' | 'ready';
  error: string | null;
  retry: () => void;
  sections: PastSection[];
  empty: string | null;
  open: (row: PastRowVM) => void;
};

/** Past requests (46): the server's past list plus requests I already answered. */
export function usePastRequests(): PastRequestsModel {
  const past = usePastQuery();
  const inbox = useInboxQuery();
  const now = useNow(60000);
  const sections = useMemo(() => {
    const handled = sectionRequests(inbox.data ?? [], { now }).handled;
    return pastSections(past.data ?? [], handled, now);
  }, [past.data, inbox.data, now]);
  const status = past.data ? 'ready' : past.isError ? 'error' : 'loading';
  return {
    title: inboxCopy.past.title,
    caption: inboxCopy.past.caption,
    backLabel: inboxCopy.past.back,
    back: () => nav.back(routes.inboxRequests),
    status,
    error: status === 'error' ? errorText(past.error, 'load') : null,
    retry: () => {
      void past.refetch();
      void inbox.refetch();
    },
    sections,
    empty: status === 'ready' && sections.length === 0 ? inboxCopy.past.empty : null,
    open: (row) => {
      if (row.href) nav.push(row.href);
    },
  };
}
