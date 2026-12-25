// The asks I keep: "Keep looking", their page ("Still looking for"), and the words for writing one down. Pure.
import type { KeptAsk } from '@/lib/api.types';
import { KEPT_ASK_MAX, KEPT_ASKS_LIMIT } from '@/lib/contract/nextStep';
import { shortDate, tidy } from '@/lib/format';

import type { AskTarget } from './askModel';

export const keptCopy = {
  title: 'Still looking for',
  back: 'Back to Network',
  stop: 'Stop looking',
  confirm: {
    title: 'Stop looking for this?',
    body: "Your words are deleted, and you won't hear about them again.",
    confirm: 'Stop looking',
    cancel: 'Keep looking',
  },
  another: 'Look for something else',
  full: `You can look for ${KEPT_ASKS_LIMIT} things at a time. Stop looking for one to start another.`,
  empty: {
    title: 'Looking for help?',
    body: "Write it down, and you'll hear when someone you know may be able to help.",
    write: 'Start looking',
  },
  /** The popup in which an ask is written down. */
  write: {
    title: 'What are you looking for?',
    body: "Only you see it. For 60 days, you'll hear when someone you know may be able to help.",
    field: 'What are you looking for?',
    placeholder: 'Someone who can fix an old bicycle',
    save: 'Start looking',
  },
  /** What happens next, after "Keep looking" or "Start looking": in a toast. */
  kept: "You'll hear when someone may be able to help.",
  see: 'See',
  /** For a screen reader. */
  stopped: 'You stopped looking for it.',
} as const;

export type KeptFindVM = {
  id: string;
  firstName: string;
  face: number;
  /** "Sam may be able to help": matching words is not knowing. */
  line: string;
  askTarget: AskTarget;
};

export type KeptAskVM = {
  id: string;
  words: string;
  /** "Until Feb 22". */
  until: string;
  found: KeptFindVM[];
};

export function keptAskVM(ask: KeptAsk, now: Date): KeptAskVM {
  return {
    id: ask.id,
    words: ask.message,
    until: untilLine(ask.closes_at, now),
    found: ask.found.map(({ person, direct }) => {
      const mutual = { id: person.id, firstName: person.first_name, face: person.avatar };
      return {
        ...mutual,
        line: direct ? `${mutual.firstName} may be able to help` : `${mutual.firstName} may now know someone who can help`,
        askTarget: { mutual, count: null, ask: '', tags: ask.tags, message: ask.message },
      };
    }),
  };
}

export const untilLine = (closesAt: string, now: Date) => `Until ${shortDate(closesAt, now)}`;

const same = (text: string) => tidy(text).toLowerCase();

/** The kept ask with these words, if I keep them already. */
export const keptWith = (kept: readonly KeptAsk[] | undefined, words: string) =>
  kept?.find((ask) => same(ask.message) === same(words));

/** Why these words cannot be kept, or null. */
export const canKeep = (words: string) => tidy(words).length > 0 && words.trim().length <= KEPT_ASK_MAX;
