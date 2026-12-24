// Asking someone I met: my limits, the Ask button, and the words of the Ask popup. Pure.
import type { AskStatus } from '@/lib/api.types';
import { errorText } from '@/lib/errors';
import { clock12, joinNames, laterSpoken, tidy } from '@/lib/format';
import { formatTag } from '@/lib/tags';

/** The longest ask, in characters (the search field and the Ask popup). */
export const MAX_ASK = 500;

/** An ask is for the person asked, or for someone they know: one example of each. */
const EXAMPLES = ['Could you look at my landing page?', 'Do you know someone who has raised a seed round?'] as const;

export const askCopy = {
  field: 'What do you need?',
  examples: EXAMPLES,
  /** The outlined pill while an ask to this person is open. */
  asked: 'Asked',
} as const;

export function askPopupCopy(name: string) {
  return {
    title: `Ask ${name}, or someone ${name} knows`,
    whoSees: `Only ${name} and the people ${name} picks see this.`,
    drafted: `Your message to ${name}, drafted for you. Edit anything.`,
    message: `Your message to ${name}`,
    send: `Send to ${name}`,
  };
}

/** Who the Ask popup is for. Built by the search rows and the Connection profile. */
export type AskTarget = {
  mutual: { id: string; firstName: string; face: number };
  /** "Sam knows 1 person who can help": the count from search; null from a profile. */
  count: number | null;
  /** The ask as typed in search; '' from a profile. */
  ask: string;
  /** The search's chips (stored form); [] from a profile. */
  tags: string[];
  /** "Ask someone else": the words of an earlier ask, kept. They stand in the field as they are. */
  message?: string;
};

/**
 * What the Ask pill and the profile's "Ask Sam for help" show for one person, from
 * getAskStatus():
 * - ask:      no open request to them, no cooldown. The filled Ask button.
 * - asked:    my request to them is open. An outlined "Asked" pill that opens it.
 * - cooldown: asked within 12 hours, nothing open. "Ask again at 9:40", disabled.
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
 * minute, so "Ask again at 9:40" never shows while 9:40 would still be refused.
 */
export function askAgainAt(until: string): Date {
  return new Date(Math.ceil(Date.parse(until) / 60000) * 60000);
}

/** The button for an AskState. `where`: the search row's pill ("Ask Sam") or the profile's button ("Ask Sam for help"). */
export type AskButtonVM = {
  label: string;
  accessibilityLabel: string;
  variant: 'primary' | 'outline';
  disabled: boolean;
};

export function askButtonVM(state: AskState, name: string, where: 'search' | 'profile', now: Date): AskButtonVM {
  if (state.kind === 'asked') {
    return { label: askCopy.asked, accessibilityLabel: `Asked ${name}`, variant: 'outline', disabled: false };
  }
  if (state.kind === 'cooldown') {
    const at = askAgainAt(state.until);
    return {
      label: `Ask again at ${clock12(at)}`,
      accessibilityLabel: `Ask ${name} again at ${laterSpoken(at, now)}`,
      variant: 'primary',
      disabled: true,
    };
  }
  const label = where === 'search' ? `Ask ${name}` : `Ask ${name} for help`;
  return { label, accessibilityLabel: label, variant: 'primary', disabled: false };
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
 * mid-sentence; acronyms ("ML hiring", "iOS") stay. Letters of any language; counted in
 * characters, so a letter outside the BMP is never cut in two.
 */
export function midSentence(label: string): string {
  const first = label.split(' ')[0] ?? '';
  const head = Array.from(first)[0] ?? '';
  return Array.from(first).length > 1 && /^\p{Lu}[\p{Ll}\p{M}\p{N}]*$/u.test(first)
    ? head.toLowerCase() + label.slice(head.length)
    : label;
}

/**
 * The drafted ask when AI is unavailable: plain, two sentences, editable. With chips: "Hi Sam, I
 * am looking for someone who knows fundraising. Could you help, or do you know someone who can?"
 * With only the search's words: those first, so a row in Inbox shows them. With neither: nothing,
 * the person writes it.
 */
export function fallbackIntroDraft(ask: string, mutualName: string, tags: readonly string[]): string {
  const closing = 'Could you help, or do you know someone who can?';
  if (tags.length > 0) {
    const topic = joinNames(tags.slice(0, 3).map((t) => midSentence(formatTag(t))));
    return `Hi ${mutualName}, I am looking for someone who knows ${topic}. ${closing}`;
  }
  const cleaned = tidy(ask);
  if (!cleaned) return '';
  // One word is a topic, as a chip is.
  if (/^[\p{L}\p{M}\p{N}-]+$/u.test(cleaned)) return `Hi ${mutualName}, I am looking for someone who knows ${midSentence(cleaned)}. ${closing}`;
  // After "Hi Sam," the ask goes on mid-sentence ("who knows…"); "ML…" keeps its capitals and a typed "i" becomes "I".
  const sentence = midSentence(cleaned).replace(/^i(?=[\s'’]|$)/, 'I');
  return `Hi ${mutualName}, ${/[.?!]$/.test(sentence) ? sentence : `${sentence}.`} ${closing}`;
}
