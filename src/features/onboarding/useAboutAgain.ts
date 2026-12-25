// "Later" on "What can people come to you for?" comes right after the first connection, when it is
// the natural press, and leaves the person with nothing a search could find. So one line asks once
// more: on the first visit to Network another day, for that day, and never again.
import { useEffect } from 'react';

import { useSession } from '@/features/auth/session';
import { useActiveFocus } from '@/features/meet/useActiveFocus';
import { useNetworkQuery } from '@/features/network/queries';
import { nav, routes } from '@/lib/nav';
import { useStore } from '@/lib/store';

import { aboutLaterStore, aboutStore } from './about';
import { askAboutAgain, onboardingCopy } from './model';

export type AboutAgain = {
  /** "Sam can't see what you're good at yet." With several people met: "The people you've met can't …". */
  text: string;
  /** "Add a sentence" */
  action: string;
  /** To the two steps; they end on Network. */
  open: () => void;
  /** Ends it for good. */
  dismiss: () => void;
};

/**
 * The line for Network, or null: nothing to say, which is almost always. Call it in the screen
 * that draws the line. `room`: false while something else has its place (the next step); it then
 * waits, and the one day it may show has not begun.
 */
export function useAboutAgain(room = true): AboutAgain | null {
  const { status, profile } = useSession();
  const later = useStore(aboutLaterStore);
  const stepsDue = useStore(aboutStore) !== null;
  const contacts = useNetworkQuery().data;
  // When this visit began: the screen came to the front, or the app did.
  const { active, since } = useActiveFocus();

  const met = (contacts ?? []).flatMap((c) => (c.kind === 'met' ? [c.first_name] : []));
  const unsaid = status === 'ready' && profile !== null && !profile.bio && profile.tags.length === 0;
  const due = room && unsaid && !stepsDue && met.length > 0 && askAboutAgain(later, since);

  useEffect(() => {
    if (due && active) aboutLaterStore.set((l) => (l && l.shown === null ? { ...l, shown: Date.now() } : l));
  }, [due, active]);

  if (!due) return null;
  const over = () => aboutLaterStore.set((l) => l && { ...l, over: true });
  return {
    text: onboardingCopy.again.text(met),
    action: onboardingCopy.again.action,
    open: () => {
      over();
      aboutStore.set('connection');
      nav.push(routes.sentence);
    },
    dismiss: over,
  };
}
