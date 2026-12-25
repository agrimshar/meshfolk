// Pure view models for Your profile (14, popups 43 to 45). Someone else's page: ./personModel.ts.
// Copy is word for word from the frames; lines marked "decided" are not drawn anywhere and were
// chosen here.
import type { MyProfile } from '@/lib/api.types';
import { charCount, tidy } from '@/lib/format';
import { MAX_TAG_LENGTH, MAX_TAGS, formatTag, isTagValid, normalizeTag } from '@/lib/tags';

/** The one sentence: 120 characters (profiles_bio_check). */
export const MAX_SENTENCE = 120;
/** First name: 40 characters (profiles_first_name_check). What it may hold: nameProblem(). */
export const MAX_FIRST_NAME = 40;
/** "Add a tag" shows this many suggestions (frame 44 shows three). */
export const MAX_SUGGESTIONS = 3;

export const profileCopy = {
  title: 'Your profile',
  back: 'Back',
  changeAvatar: 'Change avatar',
  sentenceLabel: 'What people can come to you for',
  /** decided: Your profile with no sentence. The EditCard shows this; tapping it edits. */
  sentenceEmpty: 'Add one sentence.',
  tagsLabel: 'Your tags',
  /** decided: the row at the foot. Everything that is not about you is behind it. */
  settings: 'Settings',
  settingsCaption: 'Notifications, privacy, account',
  /** Where a notification cannot arrive (the web) Settings has nothing about them. */
  settingsCaptionQuiet: 'Privacy, appearance, account',
  /** Said, not shown. */
  tagRemoved: (label: string) => `${label} removed`,
} as const;

export const avatarCopy = {
  title: 'Pick your monster',
  body: 'This is how people see you everywhere in meshfolk.',
  /** Spoken: the name of the eight faces as a group. */
  monsters: 'Monster',
  wear: 'Something to wear',
  save: 'Save',
  close: 'Close',
} as const;

export const sentenceCopy = {
  title: 'What can people come to you for?',
  fieldLabel: 'What can people come to you for',
  hint: 'One sentence. Your tags follow it.',
  save: 'Save',
  close: 'Close',
} as const;

export const addTagCopy = {
  title: 'Add a tag',
  fieldLabel: 'Tag',
  suggestionsLabel: 'Suggested from your sentence',
  submit: 'Add tag',
  close: 'Close',
  missing: 'Type a tag first.',
  /** decided */
  duplicate: 'You already have that tag.',
  /** decided */
  tooMany: `You can have up to ${MAX_TAGS} tags. Remove one first.`,
} as const;

/** decided: under the first name field, in the name step and in "Change first name". */
export const nameProblemCopy = {
  missing: 'Type your first name.',
  signs: 'Only letters, please. No numbers or signs.',
  words: 'First name only.',
  notYours: 'Use the name people call you.',
} as const;

/** Dropped by the server without a word: they never show, or turn the text around. */
const HIDDEN = /[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]/g;
/** The signs that belong to names: spaces, hyphens, apostrophes, full stops, and what Hebrew, Catalan, Japanese, Tibetan and Persian write there. */
const NAME_SIGN = /^[ .'\u2018\u2019\u05f3\u2010\u05be\u00b7\u30fb\u0f0b\u200c\u200d-]$/;
/** Digits, also those of Arabic, Persian, Hindi, Bengali, Thai, Burmese and Khmer. */
const DIGIT = /[0-9\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0e50-\u0e59\u1040-\u1049\u17e0-\u17e9]/;
/** Names that would speak for us on a stranger's phone. */
const OURS = ['admin', 'administrator', 'helpdesk', 'moderator', 'official', 'staff', 'support', 'team'];

const isLetter = (char: string) => isTagValid(char.toLowerCase());
/** (After a letter a tag may hold a mark. It may also hold + and #, which no name does.) */
const isMark = (char: string) => char !== '+' && char !== '#' && isTagValid(`a${char}`);

/**
 * The line for the field, or null for a name that can be saved. The rule of private.name_ok(),
 * with the letters of the tag rule. The server has the last word: it also refuses crude words and
 * threats (text_not_allowed), which nobody needs to read here.
 */
export function nameProblem(typed: string): string | null {
  const name = tidy(typed.replace(HIDDEN, '').replace(/[´`]/g, "'").normalize('NFKC'));
  if (!name) return nameProblemCopy.missing;
  const chars = Array.from(name);
  if (DIGIT.test(name) || !chars.some(isLetter) || !chars.every((c) => NAME_SIGN.test(c) || isLetter(c) || isMark(c))) {
    return nameProblemCopy.signs;
  }
  if (name.split(' ').length > 5) return nameProblemCopy.words;
  const words = name.toLowerCase().split(/[ .'\u2019-]+/);
  if (words.join('').includes('meshfolk') || words.some((word) => OURS.includes(word))) return nameProblemCopy.notYours;
  return null;
}

/** A tag I can remove: TagChip onRemove (its label "Remove Data engineering" comes from the chip). */
export type EditableTagVM = {
  tag: string;
  label: string;
  removeLabel: string;
};

export function editableTags(tags: readonly string[]): EditableTagVM[] {
  return tags.map((tag) => ({ tag, label: formatTag(tag), removeLabel: `Remove ${formatTag(tag)}` }));
}

/** "68 / 120" under the sentence field (frame 45). */
export function sentenceCounter(text: string): string {
  return charCount(text.length, MAX_SENTENCE);
}

/**
 * Suggestions for "Add a tag": the AI's tags first, then the local ones, without tags I
 * already have, at most three.
 */
export function suggestionList(
  ai: readonly string[] | null,
  fallback: readonly string[],
  current: readonly string[],
  max: number = MAX_SUGGESTIONS,
): string[] {
  const out: string[] = [];
  for (const raw of [...(ai ?? []), ...fallback]) {
    const tag = normalizeTag(raw);
    if (tag && !current.includes(tag) && !out.includes(tag)) out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

export type AddTagCheck = { tag: string | null; error: string | null };

/** What "Add tag" would add, or why it cannot. An empty field adds nothing and says nothing. */
export function checkNewTag(input: string, current: readonly string[]): AddTagCheck {
  const tag = normalizeTag(input);
  if (!tag) return { tag: null, error: null };
  if (current.includes(tag)) return { tag: null, error: addTagCopy.duplicate };
  if (current.length >= MAX_TAGS) return { tag: null, error: addTagCopy.tooMany };
  return { tag, error: null };
}

/**
 * update_profile writes the whole tag list. An edit made on this device's copy (`base` ->
 * `next`) is applied to the server's current list (`fresh`), so a tag added or removed on
 * another device since is kept: my removals leave, my additions join at the end, in order.
 */
export function mergeTagEdit(fresh: readonly string[], base: readonly string[], next: readonly string[]): string[] {
  const removed = new Set(base.filter((t) => !next.includes(t)));
  const kept = fresh.filter((t) => !removed.has(t));
  const added = next.filter((t) => !base.includes(t) && !kept.includes(t));
  return [...kept, ...added];
}

/** Typed tag text is capped at the stored length, in code points as the database counts. */
export function capTagInput(text: string): string {
  const chars = Array.from(text);
  return chars.length <= MAX_TAG_LENGTH ? text : chars.slice(0, MAX_TAG_LENGTH).join('');
}

/** Your profile's sentence card. */
export function sentenceCard(profile: Pick<MyProfile, 'bio'> | null): { text: string; empty: boolean } {
  const bio = profile?.bio?.trim();
  return bio ? { text: bio, empty: false } : { text: profileCopy.sentenceEmpty, empty: true };
}
