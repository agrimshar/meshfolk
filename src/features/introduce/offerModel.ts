// Introductions of two people, in the Inbox: what I am offered, what waits, and the moment one
// opens. Pure.
//
// Until both said yes the phone itself does not know who the other one is, or who has answered:
// nothing here can say more than "Waiting".
import type { ChatListItem, InboxIntroduction } from '@/lib/api.types';
import { routes } from '@/lib/routes';

import type { PendingAnswers, PersonVM } from '../inbox/model';
import { personVM, sentences } from '../inbox/model';
import type { Moment } from '../inbox/moment/model';
import { answerByLine, closesLine, closesOn } from '../inbox/when';

export const offerCopy = {
  title: (introducer: string) => `${introducer} thinks you should meet someone`,
  someone: 'Someone',
  /** The rule, where it matters. */
  rule: 'You see each other when you have both said yes.',
  yes: "I'm up for it",
  no: 'Not now',
  more: 'More',
  /** After my yes. The same words whatever the other one did. */
  saidYes: 'Sent. A chat opens when you have both said yes.',
  queued: "Saved. It sends when you're back online.",
  needsAnswer: 'Needs an answer',
  toMeet: 'Someone to meet',
  /** As the private list is called: "You introduced" beside it is about what others asked me. */
  youIntroduced: 'Introductions you made',
  through: (introducer: string) => `Through ${introducer}`,
} as const;

/** Somebody's own words are the largest text of their card, unless they would fill a small phone by themselves. */
export const wordsVariant = (text: string) => (text.length <= 90 ? 'popupTitle' : text.length <= 240 ? 'sectionHead' : 'body');

/** "Not now" cannot be taken back, so it is asked once. */
export function notNowCopy(introducer: string, closesAt: string, now: Date) {
  return {
    title: 'Skip this one?',
    body: `Nobody is told. For ${introducer} it simply closes ${closesOn(closesAt, now)}. You can't change this later.`,
    // The word of the title, as everywhere: "Not now" would read as closing the question.
    confirm: 'Skip',
    cancel: 'Keep it',
  };
}

const NONE: PendingAnswers = new Map();
const mine = (o: InboxIntroduction) => o.role === 'introduced';
/** "Not now" counts at once; a yes keeps its card until it is sent, because a chat may open then. */
const stillAsks = (o: InboxIntroduction, pending: PendingAnswers) =>
  mine(o) && o.status === 'needs_answer' && pending.get(o.id)?.kind !== 'ignore';

/** The Inbox dot and the segment it opens on. */
export const offerNeedsAnswer = (list: readonly InboxIntroduction[], pending: PendingAnswers = NONE): boolean =>
  list.some((o) => mine(o) && o.status === 'needs_answer' && !pending.has(o.id));

export type OfferVM = {
  id: string;
  introducer: PersonVM;
  title: string;
  note: string;
  answerBy: string | null;
  /** My yes is on its way. */
  sending: boolean;
  /** My yes waits for the network. */
  queued: string | null;
};

export type UnderwayRowVM = {
  id: string;
  title: string;
  line: string;
  /** The two I introduced; empty for someone I may meet, who has no face yet. */
  faces: number[];
  accessibilityLabel: string;
};

export type OfferSections = {
  offers: OfferVM[];
  /** I said yes, and it waits or closed. */
  toMeet: UnderwayRowVM[];
  /** I introduced two people, and it waits or closed. */
  made: UnderwayRowVM[];
  empty: boolean;
};

const stands = (o: InboxIntroduction, now: Date, yes = '') => (o.status === 'closed' ? 'Closed' : `${yes || 'Waiting.'} ${closesLine(o.closes_at, now)}`);

/**
 * The server's list for the Requests segment. One that opened is a chat, so it is not here; one I
 * said "Not now" to is gone for me.
 */
export function offerSections(list: readonly InboxIntroduction[], options: { pending?: PendingAnswers; now: Date; online?: boolean }): OfferSections {
  const { pending = NONE, now, online = true } = options;
  const offers = list
    .filter((o) => stillAsks(o, pending))
    .map((o): OfferVM => {
      const answering = pending.has(o.id);
      return {
        id: o.id,
        introducer: personVM(o.introducer),
        title: offerCopy.title(o.introducer.first_name),
        note: o.note ?? '',
        answerBy: answerByLine(o.closes_at, now),
        sending: answering && online,
        queued: answering && !online ? offerCopy.queued : null,
      };
    });
  const over = list.filter((o) => o.status === 'waiting' || o.status === 'closed');
  const toMeet = over
    .filter((o) => mine(o) && o.answer !== 'no')
    .map((o) => row(o, offerCopy.through(o.introducer.first_name), stands(o, now, o.answer === 'yes' ? "You're up for it." : ''), []));
  const made = over
    .filter((o) => !mine(o))
    .map((o) => row(o, pairNames((o.people ?? []).map((p) => p.person?.first_name ?? null)), stands(o, now), (o.people ?? []).flatMap((p) => p.person?.avatar ?? [])));
  return { offers, toMeet, made, empty: offers.length + toMeet.length + made.length === 0 };
}

function row(o: InboxIntroduction, title: string, line: string, faces: number[]): UnderwayRowVM {
  return { id: o.id, title, line, faces, accessibilityLabel: sentences([title, line]) };
}

/** "Ben and Maya". Someone who left the app, or whom I blocked, has no name any more. */
export function pairNames(names: readonly (string | null)[]): string {
  const known = names.filter((n): n is string => n !== null);
  return known.length === names.length ? known.join(' and ') : [...known, 'someone'].join(' and ');
}

/** Every introduction of two that opened, as its moment for me (features/inbox/moment). */
export function offerMoments(list: readonly InboxIntroduction[]): Moment[] {
  return list.flatMap((o): Moment[] => {
    if (o.status !== 'opened' || !o.conversation_id) return [];
    const base = { key: o.conversation_id, href: routes.chat(o.conversation_id) };
    if (o.role === 'introduced') {
      if (!o.other) return [];
      const title = `${o.introducer.first_name} introduced you to ${o.other.first_name}`;
      return [{ ...base, kind: 'introduced', title, first: 'me', second: personVM(o.other), covered: true }];
    }
    const [a, b] = (o.people ?? []).map((p) => p.person);
    if (!a || !b) return [];
    return [{ ...base, kind: 'opened', title: `${a.first_name} and ${b.first_name} both said yes. You introduced them.`, first: personVM(a), second: personVM(b) }];
  });
}

/** News until its chat is opened on any of my phones, and once on this one (as freshMoments). */
export function freshOfferMoments(input: {
  list: readonly InboxIntroduction[];
  chats: readonly Pick<ChatListItem, 'id' | 'unread'>[] | undefined;
  seen: readonly string[];
}): Moment[] {
  const { list, chats = [], seen } = input;
  return offerMoments(list).filter((m) => !seen.includes(m.key) && chats.some((c) => c.id === m.key && c.unread));
}
