// Someone opened my code as a link and waits for my yes: the words, and which one to show. Pure.
import type { LinkAsk } from '@/lib/api.types';
import { relativeTime } from '@/lib/format';

export const askCopy = {
  title: (name: string) => `${name} scanned your code`,
  /** Why a press is needed at all, for the owner who sees this for the first time. */
  body: 'Connect if you met.',
  accept: 'Connect',
  decline: 'Not now',
  report: (name: string) => `Report ${name}`,
  /** Several at once: "2 more after this". */
  more: (count: number) => `${count} more after this`,
} as const;

/**
 * A question that comes up over any screen can land under a finger that was on its way to
 * something else: its buttons do nothing for this long.
 */
export const ASK_SETTLE_MS = 600;

export type LinkAskVM = {
  id: string;
  firstName: string;
  face: number;
  title: string;
  /** "Just now", "5 min ago". */
  when: string;
  body: string;
  acceptLabel: string;
  declineLabel: string;
  /** Under the answers, quiet: a name is somebody's words, and this is the only place they show. */
  reportLabel: string;
  more: string | null;
};

/**
 * The one to show, without those the person closed for now: newest first, but the one on screen
 * (`showing`) stays until it is answered, or a yes meant for one person would go to another.
 */
export function nextAsk(
  asks: readonly LinkAsk[],
  later: readonly string[],
  now: Date = new Date(),
  showing: string | null = null,
): LinkAskVM | null {
  const open = asks.filter((ask) => !later.includes(ask.id));
  const ask = open.find((other) => other.id === showing) ?? open[0];
  if (!ask) return null;
  return {
    id: ask.id,
    firstName: ask.first_name,
    face: ask.avatar,
    title: askCopy.title(ask.first_name),
    when: relativeTime(ask.asked_at, now),
    body: askCopy.body,
    acceptLabel: askCopy.accept,
    declineLabel: askCopy.decline,
    reportLabel: askCopy.report(ask.first_name),
    more: open.length > 1 ? askCopy.more(open.length - 1) : null,
  };
}
