// First-time tips (35 to 37): words, order, and when each one may show. Pure.
import type { NetworkContact, TipId } from '@/lib/api.types';

export const TIP_ORDER: readonly TipId[] = ['network', 'meet', 'inbox'];

export const tipCopy: Record<TipId, { title: string; body: string }> = {
  network: {
    title: 'These are your people',
    body: 'Only people you met in person appear here. Tap one to message them.',
  },
  meet: {
    title: 'Your code is live',
    body: 'Show it in person, or scan theirs. It changes every minute.',
  },
  inbox: {
    title: 'Answer on the card',
    body: 'Only the people involved see your answer.',
  },
};

/** "1 of 3": the tip's place in TIP_ORDER, fixed per tab (frames 35 to 37). */
export function tipStep(id: TipId): string {
  return `${TIP_ORDER.indexOf(id) + 1} of ${TIP_ORDER.length}`;
}

/**
 * A tip shows only where its words are true (decided): the Network tip once someone is in
 * the bloom ("Tap one to message them"), the Inbox tip only while a card that needs my
 * answer is on screen ("Answer on the card": Inbox on Requests with the card; never on
 * Chats). The Meet tip always: the code is always live.
 */
export function tipApplies(
  id: TipId,
  data: { network?: readonly Pick<NetworkContact, 'kind'>[]; inboxCardOnScreen?: boolean },
): boolean {
  if (id === 'network') return Boolean(data.network?.some((c) => c.kind === 'met'));
  if (id === 'inbox') return data.inboxCardOnScreen === true;
  return true;
}

/** Closed tips: the server's list plus the ones closed on this device and not yet sent. */
export function closedTips(server: readonly TipId[] | undefined, local: readonly TipId[]): Set<TipId> {
  return new Set([...(server ?? []), ...local]);
}
