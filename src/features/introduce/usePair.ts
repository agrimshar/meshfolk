// The two people picked, my line to each, and "Ask them both". Shared by the two last steps, which
// are screens of their own: the lines live in draft.ts.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { useToast } from '@/components';
import { useSession } from '@/features/auth/session';
import { useNetworkQuery } from '@/features/network/queries';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { useStore } from '@/lib/store';

import { personVM, type PersonVM } from '../inbox/model';
import { draftStore, lineIn, refusedIn, refuseLines, writeLine } from './draft';
import type { OfferVM } from './offerModel';
import { offerCopy } from './offerModel';
import { lineError, metPeople, NOTE_MAX, pairCopy, startedAt, type Start } from './pairModel';
import { useResetWhenBack } from './useResetWhenBack';

export type PairLine = PersonVM & {
  text: string;
  set: (text: string) => void;
  error: string | null;
  /** The other line is written and this one is not: take it over. */
  same: { label: string; onPress: () => void } | null;
  /** The very card they will get. */
  card: OfferVM;
};

export type PairModel = {
  /** 'gone': one of the two is not somebody I met. */
  status: 'loading' | 'error' | 'gone' | 'ready';
  error: string | null;
  retry: () => void;
  back: () => void;
  lines: readonly PairLine[];
  /** From the lines to what they will see, once both are fine. The first one that is not gets the focus. */
  check: () => { missing: string | null };
  /** Sent back from the last step for its words: the line it was, by whom it is for. */
  refusedLine: string | null;
  /** The same, when which line it was is not known here. */
  wordsError: string | null;
  ask: () => void;
  asking: boolean;
  /** Why it did not go through. The lines stay. */
  askError: string | null;
  maxLength: number;
};

export type PairParams = { first: string; second: string; from?: Start };

export function usePair({ first, second, from }: PairParams, step: 'write' | 'see'): PairModel {
  const { profile } = useSession();
  const client = useQueryClient();
  const network = useNetworkQuery();
  const toast = useToast();
  const stored = useStore(draftStore);
  // What was sent, while the screen leaves: the draft is gone by then.
  const [sent, setSent] = useState<typeof stored>(null);
  const draft = sent ?? stored;
  const [checked, setChecked] = useState(false);

  const met = metPeople(network.data ?? []);
  const people = [first, second].flatMap((id) => met.find((c) => c.id === id) ?? []);
  const found = people.length === 2 && first !== second;
  const written = people.map((c) => ({ id: c.id, firstName: c.first_name, text: lineIn(draft, first, second, c.id) }));
  const refused = refusedIn(draft, first, second);
  const named = refused === 'names_the_other';
  const errors = found ? [lineError(written[0], written[1], named), lineError(written[1], written[0], named)] : [];
  const inOrder = errors.every((e) => e === null);

  const me = { id: profile?.id ?? '', firstName: profile?.first_name ?? '', face: profile?.avatar ?? 0 };
  const lines = found
    ? people.map((c, i): PairLine => {
        const other = written[1 - i];
        return {
          ...personVM(c),
          text: written[i].text,
          set: (text) => writeLine(first, second, c.id, text.slice(0, NOTE_MAX)),
          error: checked || refused ? errors[i] : null,
          same: tidy(other.text) && !tidy(written[i].text) ? { label: pairCopy.same(other.firstName), onPress: () => writeLine(first, second, c.id, other.text) } : null,
          card: { id: c.id, introducer: me, title: offerCopy.title(me.firstName), note: tidy(written[i].text), answerBy: null, sending: false, queued: null },
        };
      })
    : [];

  // Opened without the lines (a link, a reload after they were sent): back to writing them.
  const [draftRead, setDraftRead] = useState(false);
  useEffect(() => {
    let live = true;
    void draftStore.ready.then(() => live && setDraftRead(true));
    return () => {
      live = false;
    };
  }, []);
  const unwritten = step === 'see' && found && !sent && !refused && !inOrder;
  useEffect(() => {
    if (unwritten && draftRead) nav.replace(routes.introduce({ first, second, from }));
  }, [unwritten, draftRead, first, second, from]);

  const focused = useIsFocused();
  const here = useRef(false);
  useEffect(() => {
    here.current = focused;
    return () => {
      here.current = false;
    };
  }, [focused]);
  const introduce = useMutation({
    mutationFn: () =>
      api.introduceTwo({
        a: { person_id: written[0].id, note: tidy(written[0].text) },
        b: { person_id: written[1].id, note: tidy(written[1].text) },
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.introductions });
      void client.invalidateQueries({ queryKey: queryKeys.inboxIntroductions });
      haptics.success();
      setSent(stored);
      draftStore.set(null);
      toast.show(pairCopy.asked);
      nav.dismissTo(startedAt(from, first));
    },
    // Trying again cannot help: back to the words, where it is said.
    onError: (e) => {
      const code = errorCode(e);
      if (code !== 'names_the_other' && code !== 'text_not_allowed') return;
      refuseLines(first, second, written, code);
      if (here.current) nav.back(routes.introduce({ first, second, from }));
    },
  });
  useResetWhenBack(introduce);
  // Two taps in one frame are one introduction.
  const busy = useRef(false);

  let status: PairModel['status'] = 'ready';
  if (!network.data) status = network.isError ? 'error' : 'loading';
  else if (!found) status = 'gone';
  else if (unwritten) status = 'loading';

  return {
    status,
    error: status === 'error' ? errorText(network.error, 'load') : status === 'gone' ? errorText({ code: 'not_allowed' }, 'person') : null,
    retry: () => void network.refetch(),
    back: () => nav.back(routes.introduce(step === 'see' ? { first, second, from } : { first, from })),
    lines,
    refusedLine: refused && !inOrder ? written[errors.findIndex((e) => e !== null)].id : null,
    wordsError: refused && inOrder ? errorText({ code: refused }, 'introduce') : null,
    check: () => {
      const wrong = errors.findIndex((e) => e !== null);
      setChecked(wrong !== -1);
      if (wrong !== -1) return { missing: written[wrong].id };
      // The same words again would come back again.
      if (refused) return { missing: null };
      nav.push(routes.introduce({ first, second, from, see: true }));
      return { missing: null };
    },
    ask: () => {
      // Forward again after the words came back: they are still the same.
      if (refused) return nav.back(routes.introduce({ first, second, from }));
      if (busy.current || sent || !inOrder) return;
      busy.current = true;
      introduce.mutate(undefined, { onSettled: () => (busy.current = false) });
    },
    asking: introduce.isPending || sent !== null,
    askError: introduce.isError ? errorText(introduce.error, 'introduce') : null,
    maxLength: NOTE_MAX,
  };
}
