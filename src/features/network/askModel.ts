// Asking someone I met: my limits, the Ask button, and the words of the Ask popup. Pure.
import type { AskStatus, NetworkContact } from '@/lib/api.types';
import { atTime } from '@/lib/clock';
import { errorText } from '@/lib/errors';
import { countPeople, joinNames, tidy } from '@/lib/format';
import { beginsWithName, formatTag } from '@/lib/tags';

/** The longest ask, in characters (the search field and the Ask popup). */
export const MAX_ASK = 500;

/** An ask is for the person asked, or for someone they know: one example of each. */
const EXAMPLES = ['Could you look at my landing page?', 'Do you know someone who has raised a seed round?'] as const;

export const askCopy = {
  field: 'What do you need?',
  examples: EXAMPLES,
  /** While an ask to this person is open. Everywhere the same, and quieter than any "Ask Dev" beside it. */
  asked: 'Asked, waiting',
} as const;

/** "Sam may know 3 people who can help". "May", wherever it is said: matching words is not knowing. */
export const mayKnow = (count: number) => `may know ${count === 1 ? 'someone' : countPeople(count)} who can help`;

export function askPopupCopy(name: string) {
  return {
    title: `Ask ${name}, or someone ${name} knows`,
    whoSees: `Only ${name} and the people ${name} picks see this.`,
    drafted: `Your message to ${name}, drafted for you. Edit anything.`,
    message: `Your message to ${name}`,
    /** At large text the button says only the first word: the name stands in the title. */
    send: `Send to ${name}`,
    /** The button for the moment before the popup closes, and what a screen reader hears. */
    sent: `Sent to ${name}`,
  };
}

/** Who the Ask popup is for. Built by the search rows and the Connection profile. */
export type AskTarget = {
  mutual: { id: string; firstName: string; face: number };
  /** "Sam may know 3 people who can help": the count from search; null from a profile. */
  count: number | null;
  /** The ask as typed in search; '' from a profile. */
  ask: string;
  /** The search's chips (stored form); [] from a profile. */
  tags: string[];
  /** "Ask someone else": the words of an earlier ask, kept. They stand in the field as they are. */
  message?: string;
};

/** An ask I typed and did not send (unsent.ts). `from`: originOf() what the popup was opened with. */
export type Unsent = { from: string; text: string };

/** Two targets with one origin show one text: a search for the same words, or the page of the person. */
export const originOf = (target: AskTarget) => `${target.ask}|${target.message ?? ''}`;

/**
 * What I typed for this person and did not send. An ask with words of its own (a search, "Ask someone
 * else") finds only what was typed over those words; without any, the last thing I typed for them.
 */
export function unsentFor(all: Readonly<Record<string, Unsent>>, target: AskTarget): string | null {
  const mine = all[target.mutual.id];
  if (!mine) return null;
  return mine.from === originOf(target) || originOf(target) === '|' ? mine.text : null;
}

/**
 * What the way to ask one person shows, from getAskStatus():
 * - ask:      no open request to them, no cooldown.
 * - asked:    my request to them is open: "Asked, waiting", which opens it.
 * - cooldown: asked within 12 hours, nothing open: "Ask again at 9:40 PM", a line, nothing to press.
 * An open request wins over the cooldown. A cooldown that has passed reads as ask, so the
 * pill flips back on time even before the status is fetched again.
 */
export type AskState =
  | { kind: 'ask' }
  | { kind: 'asked'; requestId: string }
  | { kind: 'cooldown'; until: string };

export function askState(status: AskStatus | undefined, mutualId: string, now: Date): AskState {
  const entry = status?.mutuals.find((m) => m.mutual_id === mutualId);
  if (entry?.open_request_id) return { kind: 'asked', requestId: entry.open_request_id };
  if (entry?.cooldown_until && Date.parse(entry.cooldown_until) > now.getTime()) {
    return { kind: 'cooldown', until: entry.cooldown_until };
  }
  return { kind: 'ask' };
}

/**
 * The minute to show for a cooldown's end: the server's time rounded up to the next whole
 * minute, so "Ask again at 9:40 PM" never shows while 9:40 would still be refused.
 */
export function askAgainAt(until: string): Date {
  return new Date(Math.ceil(Date.parse(until) / 60000) * 60000);
}

/** "Ask again at 10:22 PM", "Ask again tomorrow at 9:40 AM", on the clock this device shows. `whom`: said aloud, "Ask Sam again…". */
export const askAgainLine = (until: string, now: Date, whom?: string) => `Ask ${whom ? `${whom} ` : ''}again ${atTime(askAgainAt(until), now)}`;

/** Is there anybody I met whom I may ask right now? */
export function someoneToAsk(people: readonly NetworkContact[], status: AskStatus | undefined, now: Date): boolean {
  return askLimitLine(status, now) === null && people.some((p) => p.kind === 'met' && askState(status, p.id, now).kind === 'ask');
}

/**
 * The button for an AskState. `where`: a search row ("Ask Sam") or a person's page ("Ask Sam for help").
 * "Asked, waiting" is a text button with a check (icons.accepted), wherever it stands: AskButton.tsx.
 */
export type AskButtonVM = {
  label: string;
  accessibilityLabel: string;
};

export function askButtonVM(state: AskState, name: string, where: 'search' | 'profile', now: Date): AskButtonVM {
  if (state.kind === 'asked') {
    return { label: askCopy.asked, accessibilityLabel: `${askCopy.asked} for ${name}` };
  }
  if (state.kind === 'cooldown') {
    return { label: askAgainLine(state.until, now), accessibilityLabel: askAgainLine(state.until, now, name) };
  }
  const label = where === 'search' ? `Ask ${name}` : `Ask ${name} for help`;
  return { label, accessibilityLabel: label };
}

/**
 * The line that holds Send in the Ask popup when a total limit is reached (fixes F24), in
 * the server's order (ask_open_limit is checked before ask_daily_limit), or null. The words
 * are errors.ts's, so the line before a send and the error after one never differ.
 */
export function askLimitLine(status: AskStatus | undefined, now: Date): string | null {
  if (!status) return null;
  if (status.open_count >= status.open_limit) return errorText({ code: 'ask_open_limit' }, 'ask');
  const dailyFull =
    status.daily_count >= status.daily_limit && (!status.daily_free_at || Date.parse(status.daily_free_at) > now.getTime());
  return dailyFull ? errorText({ code: 'ask_daily_limit' }, 'ask') : null;
}

/** The next moment an AskStatus changes by itself (a cooldown or the daily limit ends), or null. */
export function nextAskChange(status: AskStatus | undefined, now: Date): number | null {
  if (!status) return null;
  const times = [status.daily_free_at, ...status.mutuals.map((m) => m.cooldown_until)]
    .filter((t): t is string => Boolean(t))
    .map((t) => Date.parse(t))
    .filter((t) => t > now.getTime());
  return times.length > 0 ? Math.min(...times) : null;
}

/**
 * "Fundraising" -> "fundraising", "Développement web" -> "développement web" for use
 * mid-sentence; acronyms ("ML hiring", "iOS") and names ("Spanish") stay. Letters of any language; counted in
 * characters, so a letter outside the BMP is never cut in two.
 */
export function midSentence(label: string): string {
  const first = label.split(' ')[0] ?? '';
  const head = Array.from(first)[0] ?? '';
  return Array.from(first).length > 1 && !beginsWithName(label) && /^\p{Lu}[\p{Ll}\p{M}\p{N}]*$/u.test(first)
    ? head.toLowerCase() + label.slice(head.length)
    : label;
}

/** An ask that names what is looked for, and no more: "someone who…", "help with…", "feedback on…". */
const NAMES_IT = /^(?:someone|somebody|anyone|anybody|people|an?|help(?! me| us)|advice|feedback|tips)\s/iu;

/**
 * The drafted ask when AI is unavailable: a greeting, what I typed in the search, and the question.
 * "Hi Sam, I am looking for someone who knows fundraising. Could you help, or do you know someone who
 * can?" My words are never left out or replaced by the tags they matched; where the greeting and the
 * question would make it too long, those go. With no words the tags stand in for them, with neither
 * there is no draft.
 */
export function fallbackIntroDraft(ask: string, mutualName: string, tags: readonly string[]): string {
  const greet = (sentence: string) => `Hi ${mutualName}, ${sentence}`;
  const closing = 'Could you help, or do you know someone who can?';
  const knows = (topic: string) => `${greet(`I am looking for someone who knows ${topic}.`)} ${closing}`;
  const cleaned = tidy(ask);
  if (!cleaned) return tags.length > 0 ? knows(joinNames(tags.slice(0, 3).map((t) => midSentence(formatTag(t))))) : '';
  // One word is a topic, and so is the name of a tag.
  const topic = cleaned.replace(/[.?!]$/, '');
  if (/^[\p{L}\p{M}\p{N}-]+$/u.test(topic) || tags.some((t) => formatTag(t).toLowerCase() === topic.toLowerCase())) return knows(midSentence(topic));
  // After "Hi Sam," the ask goes on mid-sentence ("who knows…", "a lawyer"); "ML…" keeps its capitals and a typed "i" becomes "I".
  const words = midSentence(cleaned).replace(/^i(?=[\s'’]|$)/, 'I').replace(/^A(?=\s)/, 'a');
  const sentence = `${NAMES_IT.test(words) && !words.endsWith('?') ? 'I am looking for ' : ''}${words}${/[.?!]$/.test(words) ? '' : '.'}`;
  const drafts = [`${greet(sentence)} ${closing}`, greet(sentence), cleaned];
  return drafts.find((draft) => draft.length <= MAX_ASK) ?? cleaned;
}
