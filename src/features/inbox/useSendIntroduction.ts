// "Introduce Agrim", pressed: the button spins until the server has it, the popup shows for a moment
// what I just did, and then the way back to Inbox is taken. Without a network it waits on the phone.
import { onlineManager, useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useToast } from '@/components';
import { tidy } from '@/lib/format';
import { hapticOutcome } from '@/lib/haptics';
import { offlineKeys } from '@/lib/offlineQueue';
import { useReducedMotion, useTheme } from '@/theme';

import type { PersonVM } from './model';
import type { VouchVariables } from './offline';
import { savedToast, sentCopy } from './pickModel';

/** How long the picture stays once its thread is drawn. */
const SEEN_MS = 900;

export type SentIntroduction = { title: string; body: string; people: PersonVM[] };

export function useSendIntroduction(requestId: string, leave: () => void) {
  const vouch = useMutation<void, unknown, VouchVariables>({ mutationKey: offlineKeys.submitVouch });
  const toast = useToast();
  const reduced = useReducedMotion();
  const { durations } = useTheme().motion;
  const [pressed, setPressed] = useState(false);
  const [sent, setSent] = useState<SentIntroduction | null>(null);

  // The way out is taken once, and never from a screen that has been left already.
  const over = useRef(false);
  useEffect(() => {
    over.current = false;
    return () => {
      over.current = true;
    };
  }, []);
  const finish = (after?: () => void) => {
    if (over.current) return;
    over.current = true;
    leave();
    after?.();
  };
  const waits = () => finish(() => toast.show(savedToast));
  // What the picture said to the eye, for a screen reader, back in Inbox.
  const seen = () => finish(sent ? () => toast.say(`${sent.title}. ${sent.body}`) : undefined);

  const now = useRef({ waits, seen });
  useEffect(() => {
    now.current = { waits, seen };
  });
  // The network went away under it.
  const { isPaused } = vouch;
  useEffect(() => {
    if (isPaused) now.current.waits();
  }, [isPaused]);
  const hold = SEEN_MS + (reduced ? 0 : durations.progress);
  useEffect(() => {
    if (!sent) return undefined;
    const timer = setTimeout(() => now.current.seen(), hold);
    return () => clearTimeout(timer);
  }, [sent, hold]);

  return {
    sending: pressed && !sent,
    sent,
    send: (targets: readonly (PersonVM & { note: string })[]) => {
      setPressed(true);
      const people = targets.map(({ id, firstName, face }) => ({ id, firstName, face }));
      const done = hapticOutcome('success');
      vouch.mutateAsync({ request_id: requestId, targets: targets.map((t) => ({ target_id: t.id, note: tidy(t.note) })), people }).then(
        () => {
          done();
          setSent({ ...sentCopy(people.map((p) => p.firstName)), people });
        },
        // The Inbox notice says why (useFailedAnswers).
        () => finish(),
      );
      // Nobody has been asked yet, so there is no picture of it.
      if (!onlineManager.isOnline()) waits();
    },
    /** Closed by hand: on its way it goes on without the popup. */
    close: seen,
  };
}
