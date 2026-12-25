// Onboarding: words, and the draft's rules. Pure.
//
// The name makes the account's profile, alone. What people can come to you for (the sentence and
// the tags) follows right after, or, for someone who joined by scanning a code, once they have met.
import { MAX_FIRST_NAME, MAX_SENTENCE } from '@/features/profile/model';
import { calendarDaysAgo, joinNames, tidy } from '@/lib/format';
import { cleanTags } from '@/lib/tags';

export { MAX_FIRST_NAME, MAX_SENTENCE };

export const onboardingCopy = {
  back: 'Back',
  continue: 'Continue',
  later: 'Later',
  name: {
    title: 'What should people call you?',
    fieldLabel: 'First name',
    hint: 'First name only.',
    /** Someone's code was scanned: what comes next. */
    next: 'Then you can connect.',
    changeFace: 'Another monster',
    /** The way out: for who made the wrong account, or has one already. */
    another: 'Use another account',
    /** Spoken: it starts with the words on the button, for someone who says them to press it. */
    face: (words: string) => `Another monster. Now: ${words}`,
  },
  sentence: {
    title: 'What can people come to you for?',
    chips: 'Tap what fits',
    fieldLabel: 'What can people come to you for',
    placeholder: 'Or say it in your own words.',
    hint: 'One sentence is enough.',
    missing: 'Tap one or two, or write a sentence.',
    /** Under "Later". */
    waits: 'It waits in Your profile.',
  },
  /** The next day, once, on Network (useAboutAgain.ts). `met`: the first names of the people met. */
  again: {
    text: (met: readonly string[]) => `${met.length === 1 ? met[0] : "The people you've met"} can't see what you're good at yet.`,
    action: 'Add a sentence',
  },
  tags: {
    title: 'This is how people will find you.',
    suggested: 'Tap to add',
    missing: 'Add one tag, so people know what to ask you.',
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
  /** A look, 0 to 79. null: the one that came with the account (lookFromId). */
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

/** A first name as typed: no line breaks, at most 40 characters. */
export function capFirstName(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_FIRST_NAME);
}

/** The sentence as typed: one line, at most 120 characters. */
export function capSentence(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_SENTENCE);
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

/**
 * `kept`: the scanned code this device still holds (src/features/meet), asked for or not. `met` false:
 * they joined to connect and have not yet, so the other person may still stand there, waiting for a code.
 */
export function aboutMayOpen(pathname: string, kept: { askedAt: number | null } | null, now: number, met = true): boolean {
  if (!met || !TABS.includes(pathname)) return false;
  return kept === null || (kept.askedAt !== null && now - kept.askedAt > WAITS_MS);
}

/**
 * "Later" was pressed `at` that time, while the two still stood together. It is asked once more, on
 * the first visit another day (`shown`: when that was) and until that day ends. `over`: the person
 * went there from that line, or pressed "Later" a second time.
 */
export type AboutLater = { at: number; shown: number | null; over: boolean };

/** A visit after midnight on the same evening is not the next day yet. */
const A_NIGHT_MS = 8 * 60 * 60_000;

export function laterAgain(before: AboutLater | null, now: number): AboutLater {
  return before ? { ...before, over: true } : { at: now, shown: null, over: false };
}

export function askAboutAgain(later: AboutLater | null, now: number): boolean {
  if (!later || later.over) return false;
  if (later.shown !== null) return calendarDaysAgo(later.shown, now) === 0;
  return calendarDaysAgo(later.at, now) > 0 && now - later.at >= A_NIGHT_MS;
}
