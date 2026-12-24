// Asks that are kept, and the one next step on Network.
import { person, tags } from './people.ts';
import { bool, firstOf, type Infer, isoDateTime, list, nullable, object, oneOf, text, uuid } from './schema.ts';

/** The longest kept ask, and how many one person can keep at a time. */
export const KEPT_ASK_MAX = 500;
export const KEPT_ASKS_LIMIT = 5;

export interface KeepAskInput {
  /** The words of the ask. */
  message: string;
  /** The tags it was matched with (my search, or the closed request). */
  tags?: string[];
}

export const keptAsk = object({
  id: uuid,
  message: text,
  tags,
  kept_at: isoDateTime,
  /** kept_at + 60 days. */
  closes_at: isoDateTime,
  /**
   * Contacts I was told about who still fit, most recent first. direct: they may be able to help
   * themselves; else they may know someone. Someone who fits but was not told yet is never here,
   * and neither is a number: matching words is not knowing.
   */
  found: list(object({ person, direct: bool, told_at: isoDateTime })),
});
/** An ask I keep. Nobody else sees it. */
export type KeptAsk = Infer<typeof keptAsk>;

/** getKeptAsks(): newest first, at most 5. */
export const keptAsks = list(keptAsk);

const ref = text;

/** Someone scanned my code and waits for my yes. ref: the id in getLinkAsks(). No id of theirs, as there. */
const linkAskStep = object({
  kind: oneOf('link_ask'),
  ref,
  person: object({ first_name: person.fields.first_name, avatar: person.fields.avatar }),
});
/** person asks me for an introduction. ref: the request. */
const answerAskStep = object({ kind: oneOf('answer_ask'), ref, person, request_id: uuid });
/**
 * person would like to introduce me to someone. ref: the request; without a request_id, the
 * introduction in getInboxIntroductions(). Say nothing about who the other one is.
 */
const answerOfferStep = object({ kind: oneOf('answer_offer'), ref, person, request_id: nullable(uuid) });
/** I was introduced to person and have not written. other: who introduced us, while in my network. ref: the chat. */
const openedStep = object({ kind: oneOf('opened'), ref, person, other: nullable(person), conversation_id: uuid });
/**
 * A kept ask found person. direct: "Sam may be able to help"; else "Sam may now know someone who
 * can help". ref: the find. A direct one can be somebody I was only introduced to: they cannot be
 * asked (createIntroRequest answers not_allowed), a chat with them works.
 */
const askFoundStep = object({ kind: oneOf('ask_found'), ref, person, direct: bool, ask_id: uuid });
/** The people I met yesterday and have neither a line about nor written to since. One card for all. ref: the day. */
const metStep = object({ kind: oneOf('met'), ref, people: list(person) });
/** Tell person, who introduced me to other a week ago, how it went. ref: the chat. */
const thanksStep = object({ kind: oneOf('thanks'), ref, person, other: person, conversation_id: uuid });

/**
 * My ask closed a week after I sent it, without a yes: "Your ask has closed", and keepAsk() with these
 * words. The same card at the same moment whatever ended it, so say nothing about why or about whom I
 * asked. ref: the request. Comes for 14 days, until I keep those words, ask somebody else or close it.
 */
const askClosedStep = object({ kind: oneOf('ask_closed'), ref, message: text, tags });

export const nextStep = firstOf(
  linkAskStep,
  answerAskStep,
  answerOfferStep,
  openedStep,
  askFoundStep,
  metStep,
  thanksStep,
  askClosedStep,
);
/**
 * The one thing worth doing now, by `kind`. The server decides which, in this order, at every call.
 * The app writes the words; people here are in my network, never blocked, removed or suspended. A
 * newer server may send a kind this build does not know: show nothing.
 */
export type NextStep = Infer<typeof nextStep>;
export type NextStepKind = NextStep['kind'];

/** Most days there is nothing. */
export const nextStepOrNone = nullable(nextStep);
