// Introductions of two people in the Inbox: the card with Sam's words and its answers
// (useOffers), and the rows of what waits (useOffersUnderway). My yes and my "Not now" wait on the phone
// when there is no network (offline.ts).
import { onlineManager, useMutation } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { useToast } from '@/components';
import { usePendingAnswers } from '@/features/inbox/queries';
import { useClock } from '@/features/inbox/useClock';
import type { InboxIntroduction, IntroductionAnswer } from '@/lib/api.types';
import { hapticOutcome } from '@/lib/haptics';
import { offlineKeys } from '@/lib/offlineQueue';
import { useIsOnline } from '@/lib/online';

import { notNowCopy, offerCopy, offerSections, type OfferVM, type UnderwayRowVM } from './offerModel';
import type { OfferAnswerVariables } from './offline';
import { useOffersQuery } from './queries';

export type OfferPopup = { kind: 'menu' | 'notNow' | 'report'; offer: OfferVM; notNow: ReturnType<typeof notNowCopy> };

export type OffersModel = {
  /** The one shown whole, and the rest as rows that open into it. */
  card: OfferVM | null;
  rows: OfferVM[];
  openRow: (id: string) => void;
  yes: (id: string) => void;
  popup: OfferPopup | null;
  open: (kind: OfferPopup['kind'], offer: OfferVM) => void;
  closePopup: () => void;
  sayNotNow: (id: string) => void;
};

const NONE: readonly InboxIntroduction[] = [];

function useSections() {
  const { data = NONE, refetch } = useOffersQuery();
  const pending = usePendingAnswers();
  const online = useIsOnline();
  const times = useMemo(() => data.filter((o) => o.status !== 'closed' && o.status !== 'opened').map((o) => o.closes_at), [data]);
  const now = useClock(times, refetch);
  return { data, now, sections: useMemo(() => offerSections(data, { pending, now, online }), [data, pending, now, online]) };
}

export function useOffersUnderway(): { toMeet: UnderwayRowVM[]; made: UnderwayRowVM[] } {
  return useSections().sections;
}

/** `quiet`: a request stands whole on the screen, so these start folded. */
export function useOffers(quiet: boolean): OffersModel {
  const { data, now, sections } = useSections();
  const { offers } = sections;
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [popup, setPopup] = useState<OfferPopup | null>(null);
  const answer = useMutation<IntroductionAnswer, unknown, OfferAnswerVariables>({ mutationKey: offlineKeys.answerIntroduction });
  const card = offers.find((o) => o.id === openId) ?? (quiet ? null : (offers[0] ?? null));
  // One that is being read stays open when a request comes in above it.
  if (card && card.id !== openId) setOpenId(card.id);
  const closePopup = useCallback(() => setPopup(null), []);

  return {
    card,
    rows: offers.filter((o) => o !== card),
    openRow: setOpenId,
    yes: (id) => {
      const wasOnline = onlineManager.isOnline();
      const done = hapticOutcome('success');
      void answer
        .mutateAsync({ request_id: id, accept: true })
        .then(({ status }) => {
          // When it opened, the moment tells it, with its own haptic (features/inbox/moment).
          if (status !== 'waiting') return;
          done();
          if (wasOnline) toast.show(offerCopy.saidYes);
        })
        // The Inbox notice says why (useFailedAnswers).
        .catch(() => undefined);
    },
    popup,
    open: (kind, offer) => {
      const closesAt = data.find((o) => o.id === offer.id)?.closes_at ?? now.toISOString();
      setPopup({ kind, offer, notNow: notNowCopy(offer.introducer.firstName, closesAt, now) });
    },
    closePopup,
    sayNotNow: (id) => {
      const said = popup?.notNow.said;
      closePopup();
      answer.mutate({ request_id: id, accept: false });
      if (said) toast.say(said);
    },
  };
}
