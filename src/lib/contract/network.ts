// My network, one contact, and search.
import { connectionKind, person, tags } from './people.ts';
import { bool, firstOf, type Infer, int, isoDateTime, list, nullable, object, oneOf, text, uuid } from './schema.ts';

export const networkContact = object({
  ...person.fields,
  tags,
  kind: connectionKind,
  connected_at: isoDateTime,
  /** "Introduced by Sam" (introduced contacts only; null if that person deleted their account). */
  introduced_by_name: nullable(text),
  /** The later of when we connected and our last message in any shared chat. */
  last_active_at: isoDateTime,
  /** Met contacts: 1 is closest. Draw ranks 1 to 8 as petals. Introduced: null, never a petal. */
  closeness_rank: nullable(int(1)),
  /** My private line about them (setNote). Only I can see it. */
  note: nullable(text),
});
/** One of my contacts in the Network tab or All people. */
export type NetworkContact = Infer<typeof networkContact>;

export const network = list(networkContact);

export const metProfile = object({
  ...person.fields,
  kind: oneOf('met'),
  tags,
  connected_at: isoDateTime,
  bio: nullable(text),
  introduced_by_name: oneOf(null),
  intro_conversation_id: oneOf(null),
  /**
   * I can ask them for an introduction: we are connected both ways (fixes F20). False after
   * they removed me from their network only; then hide "Ask Sam for help".
   */
  can_introduce: bool,
  /** My private line about them (setNote). Only I can see it. */
  note: nullable(text),
});
/** A met contact's Connection profile: the sentence is visible. */
export type MetProfile = Infer<typeof metProfile>;

export const introducedProfile = object({
  ...person.fields,
  kind: oneOf('introduced'),
  tags,
  connected_at: isoDateTime,
  bio: oneOf(null),
  introduced_by_name: nullable(text),
  /** "Open group chat": our intro chat, if I have not left it. */
  intro_conversation_id: nullable(uuid),
  /** Only a met contact can introduce me. */
  can_introduce: oneOf(false),
  /** My private line about them (setNote). It stays when we meet. */
  note: nullable(text),
});
/** An introduced contact's screen: no sentence (product rule 3). */
export type IntroducedProfile = Infer<typeof introducedProfile>;

export const contactProfile = firstOf(metProfile, introducedProfile);
export type ContactProfile = Infer<typeof contactProfile>;

export interface SearchInput {
  /** The ask as typed. Matched by word stem without AI. At most 500 characters. */
  text?: string;
  /** Tags to match exactly, e.g. the subset ai.tagsFromAsk() returned. */
  tags?: string[];
}

export const directMatch = object({
  ...person.fields,
  tags,
  kind: connectionKind,
  introduced_by_name: nullable(text),
  /** Which of their tags the ask hit. */
  matched_tags: tags,
});
/** "Already connected": a contact who matches, by name. */
export type DirectMatch = Infer<typeof directMatch>;

export const throughMatch = object({
  mutual: person,
  count: int(1),
});
/** "Through your connections": "Sam, 2 people can help". A count only, never names. */
export type ThroughMatch = Infer<typeof throughMatch>;

export const searchResult = object({
  /**
   * The tags the ask matched, to show as chips and to send with an ask: those a contact holds, or at
   * least two of the people behind the counts. A tag only one of them holds is counted, never named.
   */
  tags,
  direct: list(directMatch),
  through: list(throughMatch),
});
export type SearchResult = Infer<typeof searchResult>;
