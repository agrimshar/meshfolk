// Remember people: my private line about someone, and the story the two of us share.
import { person } from './people.ts';
import { type Infer, isoDateTime, list, nullable, object, oneOf, text } from './schema.ts';

/**
 * The longest private line, counted as `[...line].length` once its spaces are tidied. The field is
 * `note` in getNetwork(), getProfile() and getVouchCandidates().
 */
export const NOTE_MAX = 280;

/** setNote(): my line as it is kept now, null after it was deleted. */
export const savedNote = nullable(text);

export const storyFact = object({
  /**
   * - introduced_by: someone introduced us. `person` made the introduction.
   * - met:           we met in person for the first time.
   * - met_again:     we met again.
   * - introduced_me: they introduced me to `person`.
   */
  kind: oneOf('introduced_by', 'met', 'met_again', 'introduced_me'),
  at: isoDateTime,
  /**
   * Null for met and met_again, and for introduced_by when that person is not in my network any
   * more: then say it without a name. introduced_me always has one.
   */
  person: nullable(person),
  /**
   * How the two of us met that day, for met and met_again: "Connected by link" for `link`, which is no
   * meeting in person. Null for the other kinds, and for days from before this was written down.
   */
  how: nullable(oneOf('scan', 'bump', 'link')),
});
export type StoryFact = Infer<typeof storyFact>;

/** getStory(): oldest first, never empty. Only facts the other person knows too. */
export const story = list(storyFact);
