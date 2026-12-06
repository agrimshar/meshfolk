// Onboarding (02 to 04): words and the draft's rules. Pure.
import { tidy } from '@/lib/format';
import { cleanTags } from '@/lib/tags';

export const MAX_FIRST_NAME = 40;
export const MAX_SENTENCE = 120;

export const onboardingCopy = {
  back: 'Back',
  continue: 'Continue',
  name: {
    step: 'Step 1 of 3',
    title: 'What should people call you?',
    fieldLabel: 'First name',
    hint: 'First name only.',
  },
  sentence: {
    step: 'Step 2 of 3',
    title: 'What can people come to you for?',
    fieldLabel: 'What can people come to you for',
    hint: 'One sentence is enough.',
  },
  tags: {
    step: 'Step 3 of 3',
    title: 'This is how people will find you.',
    caption: 'Drafted from your sentence.',
    finish: 'Looks right',
  },
} as const;

/** What the three steps hold until "Looks right" creates the profile. */
export type OnboardingDraft = {
  /** null: not typed yet (the field shows the Apple or Google first name). */
  firstName: string | null;
  sentence: string;
  /** null: not drafted yet. */
  tags: string[] | null;
  /** The sentence the tags were drafted from; a new sentence drafts them again. */
  tagsFrom: string | null;
  /** The person added or removed a tag: a late AI answer must not replace their list. */
  tagsEdited: boolean;
};

export const EMPTY_DRAFT: OnboardingDraft = {
  firstName: null,
  sentence: '',
  tags: null,
  tagsFrom: null,
  tagsEdited: false,
};

/** A first name as typed: no line breaks, at most 40 characters. */
export function capFirstName(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_FIRST_NAME);
}

/** The sentence as typed: one line, at most 120 characters. */
export function capSentence(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_SENTENCE);
}

/** Step 1 can continue with any first name that is not only spaces. */
export function nameReady(name: string): boolean {
  return tidy(name).length > 0;
}

/** Step 2 needs a sentence: the tags come from it. */
export function sentenceReady(sentence: string): boolean {
  return tidy(sentence).length > 0;
}

/** Step 3 needs at least one tag: with none, nobody can find you. */
export function tagsReady(tags: readonly string[] | null): boolean {
  return Boolean(tags && tags.length > 0);
}

/**
 * The tags step's list: keep the person's own edits; otherwise use the AI's tags when they
 * exist, else the local draft. Drafts again when the sentence changed.
 */
export function draftTags(
  draft: OnboardingDraft,
  sentence: string,
  ai: readonly string[] | null,
  local: readonly string[],
): { tags: string[]; tagsFrom: string; tagsEdited: boolean } {
  const s = tidy(sentence);
  const sameSentence = draft.tagsFrom === s;
  const hasAi = Boolean(ai && ai.length > 0);
  // The person's own list, or an earlier draft of this sentence while no AI answer is here.
  if (sameSentence && draft.tags && (draft.tagsEdited || !hasAi)) {
    return { tags: draft.tags, tagsFrom: s, tagsEdited: draft.tagsEdited };
  }
  const drafted = hasAi ? cleanTags(ai ?? []) : cleanTags(local);
  return { tags: drafted, tagsFrom: s, tagsEdited: false };
}
