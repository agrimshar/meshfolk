import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';

import { useScreenPopupOpen } from '@/components/openPopups';
import { useSession } from '@/features/auth/session';
import { useOpenDirectChat } from '@/features/chat/open';
import type { LinkAsk } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText, REQUEST_CLOSED_LINE } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { createStore, useStore } from '@/lib/store';

import { nextAsk, type LinkAskVM } from './askModel';
import { unlockChime } from './chime';
import { closeConnected, closeMetAgain, connectedStore, metAgainStore, showRedeemResult } from './connected';
import type { ConnectedVM, MetAgainVM } from './model';
import { useTie, type TieModel } from './useTie';

/** Asks closed with X. They do not come up by themselves again: the next step on Network keeps them until they are over. */
const laterStore = createStore<string[]>([], { persistKey: 'link-asks-later' });
/** An ask lasts 24 hours, so the newest few are all that can still matter. */
const LATER_KEPT = 50;
/** The next step on Network ("Nora scanned your code"): one that was closed comes up again. */
export const askAgain = (id: string) => laterStore.set((ids) => ids.filter((other) => other !== id));

type Chat = { onPress: () => void; pending: boolean; error: string | null };

export type MeetPopup =
  | { kind: 'connected'; person: ConnectedVM; tie: TieModel | null; sayHello: Chat; close: () => void }
  | { kind: 'again'; person: MetAgainVM; message: Chat; close: () => void }
  | {
      kind: 'ask';
      ask: LinkAskVM;
      /** The press that is on its way. */
      pending: 'yes' | 'no' | null;
      error: string | null;
      answer: (yes: boolean) => void;
      /** X, or a tap beside it: no answer. It waits on Network. */
      later: () => void;
      report: () => void;
    }
  | {
      kind: 'report';
      /** The id is the ask's: it names nobody (ReportPopup `linkAsk`). */
      person: { id: string; firstName: string };
      reported: () => void;
      /** Without a report the ask comes back. With one it is over. */
      close: () => void;
    };

export type MeetPopupsModel = {
  /** The one to show, or null. */
  popup: MeetPopup | null;
  keyOf: (popup: MeetPopup) => string;
  /** An ask that was over by the time I answered: a line for the toast, once. */
  over: string | null;
  overShown: () => void;
};

const keyOf = (popup: MeetPopup) => `${popup.kind}:${popup.kind === 'ask' ? popup.ask.id : popup.kind === 'report' ? popup.person.id : popup.person.contactId}`;

/**
 * What comes up by itself, over any screen, one at a time: the celebration first, then "Good to see
 * you again", then whoever scanned my code (askModel.ts says who first). It waits until a popup the person opened
 * has closed.
 */
export function useMeetPopups({ harness = false }: { harness?: boolean } = {}): MeetPopupsModel {
  const { status } = useSession();
  // The harness calls this itself, and the gallery wants no visitors.
  const dev = usePathname().startsWith('/dev/');
  const here = status === 'ready' && dev === harness;
  const connected = useStore(connectedStore);
  const again = useStore(metAgainStore);
  const tie = useTie(connected);
  const chat = useOpenDirectChat();
  const asks = useLinkAsks(here);

  const chatWith = (contactId: string, close: () => void): Chat => ({
    onPress: () => chat.open(contactId, close),
    pending: chat.pendingId !== null,
    error: chat.error,
  });
  const closing = (close: () => void) => () => {
    chat.clearError();
    close();
  };

  let next: MeetPopup | null = null;
  if (!here) next = null;
  else if (connected) {
    const close = closing(closeConnected);
    next = { kind: 'connected', person: connected, tie, sayHello: chatWith(connected.contactId, close), close };
  } else if (again) {
    const close = closing(closeMetAgain);
    next = { kind: 'again', person: again, message: chatWith(again.contactId, close), close };
  } else if (asks.reporting) next = { kind: 'report', person: asks.reporting, reported: asks.reported, close: asks.reportClosed };
  else if (asks.ask) next = { kind: 'ask', ask: asks.ask, pending: asks.pending, error: asks.error, answer: asks.answer, later: asks.later, report: asks.report };

  // Its turn comes when no popup of a screen is open, and it keeps the turn until it closes.
  const blocked = useScreenPopupOpen();
  const [turn, setTurn] = useState(false);
  if (turn !== (next !== null) && (turn || !blocked)) setTurn(!turn);

  return { popup: turn ? next : null, keyOf, over: asks.over, overShown: asks.overShown };
}

function useLinkAsks(enabled: boolean) {
  const client = useQueryClient();
  const later = useStore(laterStore);
  /** Before that, one that was closed could come up for a moment. */
  const [laterRead, setLaterRead] = useState(false);
  useEffect(() => {
    let live = true;
    void laterStore.ready.then(() => live && setLaterRead(true));
    return () => {
      live = false;
    };
  }, []);
  const [sending, setSending] = useState<{ id: string; yes: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ id: string; firstName: string } | null>(null);
  if (!enabled && reporting) setReporting(null);
  const query = useQuery({ queryKey: queryKeys.linkAsks, queryFn: () => api.getLinkAsks(), enabled });
  const [showing, setShowing] = useState<string | null>(null);
  const ask = enabled && laterRead ? nextAsk(query.data ?? [], later, new Date(), showing) : null;
  if ((ask?.id ?? null) !== showing) setShowing(ask?.id ?? null);

  /** Answered or over: gone from here, and from the next step on Network, which names the same ask. */
  const drop = (id: string) => {
    client.setQueryData<LinkAsk[]>(queryKeys.linkAsks, (list) => list?.filter((other) => other.id !== id));
    void client.invalidateQueries({ queryKey: queryKeys.nextStep });
  };

  const answer = (yes: boolean) => {
    if (!ask || sending) return;
    unlockChime();
    setSending({ id: ask.id, yes });
    setError(null);
    api
      .answerLinkAsk(ask.id, yes)
      .then((result) => {
        if (yes && 'contact' in result) showRedeemResult(result);
        else if (yes) setOver(REQUEST_CLOSED_LINE);
        drop(ask.id);
      })
      .catch((e: unknown) => {
        // Over, or answered on my other phone: nothing is left to press.
        if (errorCode(e) === 'not_allowed') {
          drop(ask.id);
          setOver(errorText(e, 'answer'));
        } else setError(errorText(e, 'answer'));
      })
      .finally(() => setSending(null));
  };

  return {
    ask,
    pending: sending && sending.id === ask?.id ? ((sending.yes ? 'yes' : 'no') as 'yes' | 'no') : null,
    error,
    answer,
    later: () => {
      if (!ask || sending) return;
      setError(null);
      laterStore.set((ids) => [...ids, ask.id].slice(-LATER_KEPT));
    },
    report: () => {
      if (!ask || sending) return;
      setError(null);
      setReporting({ id: ask.id, firstName: ask.firstName });
    },
    reporting,
    /** Nobody says yes after a report. As after every no they hear nothing; a block has ended it already. */
    reported: () => {
      if (!reporting) return;
      const { id } = reporting;
      drop(id);
      api.answerLinkAsk(id, false).then(() => drop(id), () => undefined);
    },
    reportClosed: () => setReporting(null),
    over,
    overShown: () => setOver(null),
  };
}
