// The one next step on Network: which one, where it goes, and putting it away.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { useSession } from '@/features/auth/session';
import type { Thankable } from '@/features/introduce/madeModel';
import { useMomentFirst } from '@/features/inbox/moment/useMoment';
import { askAgain } from '@/features/meet/useMeetPopups';
import { api } from '@/lib/backend';
import { nav } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';

import { stepVM, type StepVM } from './stepModel';

export type NextStepModel = {
  /** Null most days. */
  step: StepVM | null;
  act: () => void;
  /** Ends this reason for good. */
  dismiss: () => void;
  /** The thank-you popup is open for this introduction. */
  thanks: Thankable | null;
  closeThanks: () => void;
  /** This ask of mine is open, from the step that says it closed. */
  asked: string | null;
  closeAsked: () => void;
  /** It is known whether there is one. */
  known: boolean;
};

export function useNextStep(): NextStepModel {
  const { status } = useSession();
  const client = useQueryClient();
  const query = useQuery({ queryKey: queryKeys.nextStep, queryFn: () => api.getNextStep(), enabled: status === 'ready' });
  const { data, dataUpdatedAt } = query;
  // Read against the time it was looked up: "yesterday" was true then.
  const step = useMemo(() => (data ? stepVM(data, new Date(dataUpdatedAt)) : null), [data, dataUpdatedAt]);
  const [thanks, setThanks] = useState<Thankable | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  // The moment or the popup that says the same thing comes first.
  const toldFirst = useMomentFirst(step?.kind === 'opened' ? step.ref : null) || (step?.kind === 'thanks' && thanks !== null);

  // Back here with a step on show: I may just have done it. Without one there is nothing to look up:
  // a new reason arrives as a notification or with a catch-up (src/lib/realtime/nextStep.ts).
  useFocusEffect(
    useCallback(() => {
      if (client.getQueryData(queryKeys.nextStep)) void client.invalidateQueries({ queryKey: queryKeys.nextStep });
    }, [client]),
  );

  const dismiss = () => {
    if (!step) return;
    client.setQueryData(queryKeys.nextStep, null);
    // The next reason, if there is one; when closing it failed, the same one comes back.
    const after = () => void client.invalidateQueries({ queryKey: queryKeys.nextStep });
    void api.dismissStep(step.kind, step.ref).then(after, after);
  };

  return {
    step: toldFirst ? null : step,
    act: () => {
      if (!step) return;
      const { go } = step;
      if (go.to === 'thank') setThanks(go.thanks);
      else if (go.to === 'asked') {
        // It says so once. Both ways on are in the popup, and the ask stays under Requests.
        setAsked(go.id);
        dismiss();
      } else if (go.to === 'scanned') {
        askAgain(go.id);
        void client.invalidateQueries({ queryKey: queryKeys.linkAsks });
      } else nav.push(go.href);
    },
    dismiss,
    thanks,
    closeThanks: () => setThanks(null),
    asked,
    closeAsked: () => setAsked(null),
    known: query.isFetched,
  };
}
