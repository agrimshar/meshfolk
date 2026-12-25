// "Introduce someone": the people I can pick for one ask, and the confirm that opens over them.
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';

import { useMyLines } from '@/features/memory/hooks';
import { aiStaleTime, aiText, withAiCap } from '@/lib/ai';
import type { VouchCandidate } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { countPeople, joinNames, tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { isRouteId } from '@/lib/routes';

import { MAX_LINE, personVM, type PersonVM, type Req } from './model';
import {
  fallbackNote,
  introduceCopy,
  MAX_PICKS,
  nobodyFits,
  pickCopy,
  pickSections,
  pickTitle,
  type PickSection,
} from './pickModel';
import { usePendingAnswers } from './queries';
import { useClock } from './useClock';
import { useOpenRequest } from './useOpenRequest';
import { useSendIntroduction, type SentIntroduction } from './useSendIntroduction';

export type IntroNote = PersonVM & {
  note: string;
  setNote: (value: string) => void;
  /** Still the text drafted for me. */
  drafted: boolean;
  fieldLabel: string;
  /** Null while this is the only person. */
  remove: { label: string; onPress: () => void } | null;
};

export type IntroduceModel = {
  open: boolean;
  requester: PersonVM;
  title: string;
  body: string;
  /** One per person, in the order picked. */
  notes: IntroNote[];
  maxLength: number;
  confirmLabel: string;
  canConfirm: boolean;
  confirm: () => void;
  /** "Add another": back to the list with everyone picked so far. Null at three, or with nobody left. */
  another: { label: string; onPress: () => void } | null;
  /** On its way: the button spins. */
  sending: boolean;
  /** The server has it: the form makes room for this for a moment, then the way out is taken. */
  sent: SentIntroduction | null;
  /** Closed without sending: a person just tapped is not picked after all. After it: back to Inbox. */
  close: () => void;
};

export type PickModel = {
  /** 'gone': the ask is over, or answered already. */
  status: 'loading' | 'error' | 'gone' | 'ready';
  copy: typeof pickCopy;
  title: string;
  /** The words of the ask. */
  ask: string;
  error: string | null;
  retry: () => void;
  back: () => void;
  /** Nobody to introduce yet: the way to meet someone. */
  meet: () => void;
  query: string;
  setQuery: (value: string) => void;
  sections: PickSection[];
  /** The search found nobody. */
  noMatch: string | null;
  /** Said to a screen reader while searching: "3 people". */
  found: string | null;
  /** "Only you see your private lines.", when somebody has one. */
  privateLine: string | null;
  /** "If you meet someone by Thursday, they show up here." */
  nobodyLine: string | null;
  pick: (id: string) => void;
  /** Picked so far: their faces and names, and the way back to the confirm. */
  tray: { people: PersonVM[]; names: string; label: string; accessibilityLabel: string; onPress: () => void } | null;
  introduce: IntroduceModel;
};

const NOBODY: readonly VouchCandidate[] = [];
const canPick = (r: Req) => r.role === 'mutual' && (r.status === 'needs_answer' || r.can_add);

export function usePick(requestId: string): PickModel {
  const id = isRouteId(requestId) ? requestId : '';
  const leave = () => nav.back(routes.inboxRequests);
  // Once I press "Introduce Agrim" the way out is taken below, when the picture has been seen.
  const pressed = useRef(false);
  const { inbox, sure, request, answered, answeredHere } = useOpenRequest(id, () => (pressed.current ? undefined : leave()), canPick);
  const now = useClock();
  // An answer to this ask already waits on the phone.
  const waiting = usePendingAnswers().has(id);
  const open = Boolean(request && canPick(request)) && !waiting;
  const candidates = useQuery({
    queryKey: queryKeys.vouchCandidates(id),
    queryFn: () => api.getVouchCandidates(id),
    enabled: open,
    // Someone I met a minute ago is in it.
    staleTime: 0,
  });
  const people = useMyLines(candidates.data ?? NOBODY);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<readonly string[]>([]);
  // The person whose tap opened the confirm. Picked for good with "Add another"; closing the
  // confirm forgets them (they stay here until the next tap, so its words hold while it leaves).
  const [tapped, setTapped] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState<Record<string, string>>({});
  // What the screen showed when I sent: my own answer does not reorder it behind the popup.
  const [left, setLeft] = useState<{ title: string; sections: PickSection[] } | null>(null);
  const sending = useSendIntroduction(id, () => {
    setConfirming(false);
    leave();
  });

  const requester = request?.requester.first_name ?? '';
  const chosen = useMemo(
    () => [...picked, ...(tapped ? [tapped] : [])].flatMap((p) => people.find((c) => c.id === p) ?? []),
    [picked, tapped, people],
  );
  const kept = chosen.filter((c) => c.id !== tapped);
  const keptNames = joinNames(kept.map((c) => c.first_name));
  const sections = pickSections(people, query, picked);
  const places = MAX_PICKS - (request?.targets?.length ?? 0);
  const copy = introduceCopy(
    requester,
    chosen.map((c) => c.first_name),
  );

  // The AI gets first names and the ask, never my private line.
  const drafts = useQueries({
    queries: chosen.map((c) => ({
      queryKey: queryKeys.vouchDraft(id, c.id),
      queryFn: () =>
        withAiCap(() =>
          api.ai.draftVouch({ ask: request?.message ?? '', requester_first_name: requester, target_first_name: c.first_name }),
        ),
      enabled: Boolean(request),
      staleTime: aiStaleTime,
      retry: false,
    })),
  });

  const drop = (personId: string) => {
    if (personId === tapped) setTapped(null);
    else setPicked((all) => all.filter((p) => p !== personId));
  };
  const notes: IntroNote[] = chosen.map((c, i) => {
    const mine = typed[c.id];
    return {
      ...personVM(c),
      note: mine ?? aiText(drafts[i]?.data) ?? fallbackNote(requester, c.first_name),
      setNote: (value) => setTyped((t) => ({ ...t, [c.id]: value.slice(0, MAX_LINE) })),
      drafted: mine === undefined,
      fieldLabel: copy.fieldLabel(c.first_name),
      remove: chosen.length > 1 ? { label: copy.remove(c.first_name), onPress: () => drop(c.id) } : null,
    };
  });
  const ready = open && notes.length > 0 && notes.length <= places && notes.every((n) => tidy(n.note).length > 0);

  const title = request ? pickTitle(requester, kept.length + (request.targets?.length ?? 0) > 0) : '';
  const send = () => {
    if (!ready || !answered()) return;
    pressed.current = true;
    setLeft({ title, sections });
    sending.send(notes);
  };

  let status: PickModel['status'] = 'loading';
  // Answered: the screen is on its way out and keeps what it shows.
  if (answeredHere) status = 'ready';
  else if ((sure && !open) || waiting || id === '') status = 'gone';
  else if (open && candidates.data) status = 'ready';
  else if (candidates.isError || inbox.isError) status = 'error';
  const searching = query.trim() !== '';
  const count = sections.reduce((n, s) => n + s.rows.length, 0);

  return {
    status,
    copy: pickCopy,
    title: left?.title ?? title,
    ask: request?.message ?? '',
    error: status === 'error' ? errorText(candidates.error ?? inbox.error, 'load') : null,
    retry: () => {
      if (!open) void inbox.refetch();
      void candidates.refetch();
    },
    back: leave,
    meet: () => nav.push(routes.meet),
    query,
    setQuery,
    sections: left?.sections ?? sections,
    noMatch: status === 'ready' && searching && count === 0 ? pickCopy.noMatch : null,
    found: searching && count > 0 ? countPeople(count) : null,
    privateLine: people.some((c) => c.note) ? pickCopy.private : null,
    nobodyLine: searching ? null : nobodyFits(request?.answer_by ?? null, now),
    pick: (personId) => {
      if (confirming || kept.length >= places) return;
      setTapped(personId);
      setConfirming(true);
    },
    tray:
      kept.length > 0
        ? {
            people: kept.map(personVM),
            names: keptNames,
            label: pickCopy.done,
            accessibilityLabel: `${pickCopy.done} with ${keptNames}`,
            onPress: () => {
              setTapped(null);
              setConfirming(true);
            },
          }
        : null,
    introduce: {
      open: confirming && status === 'ready',
      requester: request ? personVM(request.requester) : { id: '', firstName: '', face: 0 },
      title: copy.title,
      body: copy.body,
      notes,
      maxLength: MAX_LINE,
      confirmLabel: copy.confirm,
      canConfirm: ready,
      confirm: send,
      another:
        chosen.length < places && people.length > chosen.length
          ? {
              label: copy.another,
              onPress: () => {
                if (tapped) setPicked((all) => [...all, tapped]);
                setTapped(null);
                setQuery('');
                setConfirming(false);
              },
            }
          : null,
      sending: sending.sending,
      sent: sending.sent,
      close: () => (answeredHere ? sending.close() : setConfirming(false)),
    },
  };
}
