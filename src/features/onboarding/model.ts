// Onboarding: words, and the draft's rules. Pure.
//
// The name makes the account's profile, alone. What people can come to you for (the sentence and
// the tags) follows right after, or, for someone who joined by scanning a code, once they have met.
import { joinNames, tidy } from '@/lib/format';
import { cleanTags } from '@/lib/tags';

export const MAX_FIRST_NAME = 40;
export const MAX_SENTENCE = 120;
/** The faces of "Pick your monster". */
export const FACES = 8;

export const onboardingCopy = {
  back: 'Back',
  continue: 'Continue',
  later: 'Later',
  name: {
    title: 'What should people call you?',
    fieldLabel: 'First name',
    hint: 'First name only.',
    missing: 'Type your first name.',
    /** Someone's code was scanned: what comes next. */
    next: 'Then you can connect.',
    changeFace: 'Another monster',
    /** Spoken: it starts with the words on the button, for someone who says them to press it. */
    face: (n: number) => `Another monster. This is ${n} of ${FACES}`,
  },
  sentence: {
    title: 'What can people come to you for?',
    chips: 'Tap what fits',
    fieldLabel: 'What can people come to you for',
    placeholder: 'Or say it in your own words.',
    hint: 'One sentence is enough.',
    missing: 'Tap one or two, or write a sentence.',
  },
  tags: {
    title: 'This is how people will find you.',
    suggested: 'Tap to add',
    missing: 'Add one tag, so people can find you.',
    finish: 'Looks right',
    /** The yes counts for the whole app (search, asks, notes), so the question says so. */
    askAiTitle: 'Turn on the AI helper?',
    askAi: 'It suggests tags here, and helps you search and ask later. Your words go to an outside AI service. You can turn it off in Settings.',
    askAiYes: 'Turn it on',
    askAiNo: 'No thanks',
    asking: 'Reading your sentence',
    /** The AI answered: its tags are on the list, or under it when the list is the person's own. */
    asked: 'New suggestions are here.',
    /** The AI said yes to, but nothing came back. */
    noAi: 'No suggestions came back. The tags here are from your own words.',
    removed: (tag: string) => `${tag} removed`,
    added: (tag: string) => `${tag} added`,
  },
} as const;

/**
 * What people come to someone for, at work and at home: the examples, and a way to be done
 * without typing. Each is a tag as it is stored. Eight fit a small phone with the field below them.
 */
export const TOPICS = ['hiring', 'design', 'coding', 'writing', 'cooking', 'travel', 'fixing-things', 'music'] as const;

/** What the steps hold on this device until they are saved. */
export type OnboardingDraft = {
  /** null: not typed yet (the field shows the Apple or Google first name). */
  firstName: string | null;
  /** null: the face that came with the account (faceOf). */
  face: number | null;
  /** The person's own words. Empty while the sentence is the one the topics make. */
  sentence: string;
  /** Topics tapped, in the order they were tapped. */
  picks: string[];
  /** null: not drafted yet. */
  tags: string[] | null;
  /** What the tags were drafted from (tagsKey); something else drafts them again. */
  tagsFrom: string | null;
  /** The person added or removed a tag: a late AI answer must not replace their list. */
  tagsEdited: boolean;
};

export const EMPTY_DRAFT: OnboardingDraft = {
  firstName: null,
  face: null,
  sentence: '',
  picks: [],
  tags: null,
  tagsFrom: null,
  tagsEdited: false,
};

/** The monster a new person gets: the same one each time they open the app before they are done. */
export function faceOf(userId: string | undefined): number {
  let sum = 0;
  for (const char of userId ?? '') sum += char.charCodeAt(0);
  return sum % FACES;
}

/** A first name as typed: no line breaks, at most 40 characters. */
export function capFirstName(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_FIRST_NAME);
}

/** The sentence as typed: one line, at most 120 characters. */
export function capSentence(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_SENTENCE);
}

/** Any first name that is not only spaces. */
export function nameReady(name: string): boolean {
  return tidy(name).length > 0;
}

/** Something to say: the tags come from it. */
export function sentenceReady(sentence: string): boolean {
  return tidy(sentence).length > 0;
}

/** At least one tag: with none, nobody can find you. */
export function tagsReady(tags: readonly string[] | null): boolean {
  return Boolean(tags && tags.length > 0);
}

export function togglePick(picks: readonly string[], topic: string): string[] {
  return picks.includes(topic) ? picks.filter((p) => p !== topic) : [...picks, topic];
}

/** "Come to me for cooking, travel and fixing things." from the topics; all of them still fit. */
export function sentenceFromPicks(picks: readonly string[]): string {
  return picks.length > 0 ? `Come to me for ${joinNames(picks.map((p) => p.replace(/-/g, ' ')))}.` : '';
}

/** What will be saved: the person's own words where they wrote some, else what the topics say. */
export function draftSentence(draft: Pick<OnboardingDraft, 'sentence' | 'picks'>): string {
  return sentenceReady(draft.sentence) ? draft.sentence : sentenceFromPicks(draft.picks);
}

/** What a list of tags was drafted from. */
function tagsKey(draft: Pick<OnboardingDraft, 'picks'>, sentence: string): string {
  return [tidy(sentence), ...draft.picks].join('|');
}

/**
 * The tags step's list: the person's own edits stay; otherwise the topics they tapped, then the
 * AI's tags when they exist, else the ones from the words on this device. Drafted again when the
 * sentence or the topics changed.
 */
export function draftTags(
  draft: OnboardingDraft,
  sentence: string,
  ai: readonly string[] | null,
  local: readonly string[],
): { tags: string[]; tagsFrom: string; tagsEdited: boolean } {
  const from = tagsKey(draft, sentence);
  const same = draft.tagsFrom === from;
  const hasAi = Boolean(ai && ai.length > 0);
  // The person's own list, or an earlier draft while no AI answer is here.
  if (same && draft.tags && (draft.tagsEdited || !hasAi)) {
    return { tags: draft.tags, tagsFrom: from, tagsEdited: draft.tagsEdited };
  }
  return { tags: cleanTags([...draft.picks, ...(hasAi ? (ai ?? []) : local)]), tagsFrom: from, tagsEdited: false };
}

const SUGGESTED = 5;

/**
 * Chips under the list, one tap each: what the sentence suggests and is not on it; with nothing
 * left of that, topics, so there is always something to tap while the list is short.
 */
export function moreTags(tags: readonly string[], ai: readonly string[] | null, local: readonly string[]): string[] {
  const from = (list: readonly string[]) => cleanTags(list).filter((t) => !tags.includes(t));
  const own = from([...(ai ?? []), ...local]);
  return (own.length > 0 || tags.length > 2 ? own : from(TOPICS)).slice(0, SUGGESTED);
}

/** Where the two steps after the connection may come up: a tab as it starts, never a page above it. */
const TABS = ['/network', '/meet', '/inbox'];
/** This long after "Connect" the owner's yes is what the person waits for. */
const WAITS_MS = 10 * 60_000;

/** `kept`: the scanned code this device still holds (src/features/meet), asked for or not. */
export function aboutMayOpen(pathname: string, kept: { askedAt: number | null } | null, now: number): boolean {
  if (!TABS.includes(pathname)) return false;
  return kept === null || (kept.askedAt !== null && now - kept.askedAt > WAITS_MS);
}
