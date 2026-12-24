// Introduce two people, the introductions I made, and the thank-you.
import { person } from './people.ts';
import { bool, type Infer, isoDateTime, list, nullable, object, oneOf, text, uuid } from './schema.ts';

/** The longest line to one of the two, and the longest thank-you (an ordinary message). */
export const INTRODUCTION_NOTE_MAX = 500;
export const THANKS_MAX = 2000;

export interface IntroduceTwoInput {
  /** The two people, both met in person, each with the line that only they read until it opens. */
  a: { person_id: string; note: string };
  b: { person_id: string; note: string };
}

export const inboxIntroduction = object({
  id: uuid,
  /** introducer: I introduced the two. introduced: someone wants to introduce me. */
  role: oneOf('introducer', 'introduced'),
  /**
   * - needs_answer: it waits for my yes or no, until closes_at (introduced only).
   * - waiting:      not everyone said yes. Never say more: the app does not know who did, or
   *                 whether it can still open.
   * - opened:       both said yes. conversation_id is the group chat, `other` the person I met.
   * - closed:       day 7 came without a yes from both, or I said no. No reason, for anyone.
   */
  status: oneOf('needs_answer', 'waiting', 'opened', 'closed'),
  introducer: person,
  /**
   * Introducer only (else null): the two, in the order I named them, with my line to each. person
   * is null once their account is gone or I blocked them; note is null once it is gone.
   */
  people: nullable(list(object({ person: nullable(person), note: nullable(text) }))),
  /** Introduced only (else null): what the introducer wrote to me. */
  note: nullable(text),
  /** Introduced only: who I was introduced to. Null until it opened, and once they are gone. */
  other: nullable(person),
  /** My own answer (introduced only). */
  answer: oneOf('yes', 'no', null),
  made_at: isoDateTime,
  /** made_at + 7 days. */
  closes_at: isoDateTime,
  opened_at: nullable(isoDateTime),
  /** The group chat, while I am in it. */
  conversation_id: nullable(uuid),
});
/** An introduction that someone started by introducing two people. Asks are in getInbox(). */
export type InboxIntroduction = Infer<typeof inboxIntroduction>;

/** getInboxIntroductions(): what needs my answer first, then waiting, opened, closed; newest first in each. */
export const inboxIntroductions = list(inboxIntroduction);

export const introductionAnswer = object({
  /** As in the Inbox. A yes reads waiting until the other said yes too, and also when it never opens. */
  status: oneOf('waiting', 'opened', 'closed'),
  /** The group chat, when it opened. */
  conversation_id: nullable(uuid),
});
export type IntroductionAnswer = Infer<typeof introductionAnswer>;

export const madeIntroduction = object({
  /** Opaque: a key for the list, nothing to open. */
  id: text,
  /** Two entries: after an ask, who asked and whom I picked. Null as in the Inbox; never both. */
  people: list(nullable(person)),
  made_at: isoDateTime,
  closes_at: isoDateTime,
  opened_at: nullable(isoDateTime),
  status: oneOf('waiting', 'opened', 'closed'),
  /** The group chat, while I am in it. */
  conversation_id: nullable(uuid),
  /** What the two wrote me with "Thank ...", at most one each. The messages are in our own chats. */
  thanks: list(object({ person: nullable(person), body: text, sent_at: isoDateTime })),
});
/** One introduction I made, from an ask or by introducing two people myself. */
export type MadeIntroduction = Infer<typeof madeIntroduction>;

/**
 * getIntroductions(): for me alone. Say no total, and nothing about what became of the two: the
 * server leaves out that it does not know.
 */
export const introductions = object({
  /** Newest first, at most 200. */
  introductions: list(madeIntroduction),
  /** The thread between two faces of my network picture: at most the 6 newest that opened. Person ids. */
  threads: list(object({ a: uuid, b: uuid })),
});
export type Introductions = Infer<typeof introductions>;
export type IntroductionThread = Introductions['threads'][number];

/** thankIntroducer(): our direct chat, where the message is now. */
export const thanksSent = object({ conversation_id: uuid });
export type ThanksSent = Infer<typeof thanksSent>;

export const openThanks = object({
  /** The group chat of the introduction. */
  conversation_id: uuid,
  introducer: person,
  /** Who I was introduced to. Null once their account is gone or I blocked them. */
  other: nullable(person),
  opened_at: isoDateTime,
  /**
   * Time to ask me, once: 7 to 30 days on, both of us wrote, and I have not said "Not now". After
   * an ask only the one who asked is asked. False: offer it quietly in the group chat at most.
   */
  ask_now: bool,
});
/** An introduction I have not said thank you for. */
export type OpenThanks = Infer<typeof openThanks>;

/** getOpenThanks(): newest first, at most 50. */
export const openThanksList = list(openThanks);
