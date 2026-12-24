// What stands in the row over the tab bar beside "All people": the next step, or, when there is none,
// the one line about what nobody can see of me yet.
import { useState } from 'react';

import { useSession } from '@/features/auth/session';
import { useAboutAgain } from '@/features/onboarding/useAboutAgain';
import { useWebNotice } from '@/features/push/webNotice';

import type { NextStepModel } from './useNextStep';

export type HomeCard = {
  /** Another card has another key. */
  key: string;
  /** Null: about several people. */
  face: number | null;
  title: string;
  action: string;
  act: () => void;
  dismiss: () => void;
};

/** `room`: false while the row is not there. */
export function useHomeCard(next: NextStepModel, room: boolean): HomeCard | null {
  const { profile } = useSession();
  const about = useAboutAgain(room && next.known && next.step === null);
  // In a browser, once: nothing reaches it while it is closed. Not in the place of a card that was
  // just put away: that waits until the app is opened again.
  const [putAway, setPutAway] = useState(false);
  const web = useWebNotice(room && next.known && next.step === null && about === null && !putAway);
  const away = (dismiss: () => void) => () => {
    setPutAway(true);
    dismiss();
  };
  const { step } = next;
  const mine = profile?.avatar ?? 0;
  if (step) return { key: `${step.kind} ${step.ref}`, face: step.kind === 'ask_closed' ? mine : step.face, title: step.title, action: step.action, act: next.act, dismiss: away(next.dismiss) };
  if (!about) return web && { key: 'web', face: null, ...web };
  // My own face: it is about me. A title has no full stop.
  return { key: 'about', face: mine, title: about.text.replace(/\.$/, ''), action: about.action, act: about.open, dismiss: away(about.dismiss) };
}
