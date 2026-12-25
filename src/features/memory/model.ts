// Remember people, as pure rules: the words of a story, and the place offered to the next person.
import type { TimelineEntry } from '@/components/Timeline';
import type { NetworkContact, StoryFact } from '@/lib/api.types';
import { calendarDaysAgo, HOUR, joinNames, monthKey, monthLabel, shortDate, tidy, type DateInput } from '@/lib/format';

// ── My line ───────────────────────────────────────────────────────────────────────────────

export const noteCopy = {
  /** Under the line while the server does not have it yet: no connection, or trouble on our side. */
  waiting: "Kept on this device. We'll save it online as soon as we can.",
} as const;

/** The closed line on the Connected popup, and the field it opens. */
export const firstNoteCopy = {
  prompt: 'Where did you meet?',
  /** In the open field, short enough for a small phone. */
  placeholder: 'Where you met',
  privacy: 'Only you see this',
  save: 'Save',
  cancel: 'Cancel',
  saved: 'Saved. Only you see this.',
  /** Not the place itself: the other person is looking at this screen. */
  samePlace: 'Same place as before',
} as const;

// ── The same place for the next person ────────────────────────────────────────────────────

/** Kept on this device only. */
export type LastPlace = { text: string; at: number; contactId: string };

export const PLACE_MS = 4 * HOUR;
const PLACE_MAX = 40;

/** The place in an answer to "Where did you meet?": its first few words, or null. "Design Night, by the coffee" is "Design Night". */
export function placeIn(answer: string): string | null {
  const [first] = answer.split(/[,.;:!?\n()]|\s[-–—]\s/);
  const place = tidy(first ?? '');
  return place.length >= 2 && place.length <= PLACE_MAX ? place : null;
}

/** The place to offer for this person, or null: a few hours old at most, and not from their own line. */
export function placeFor(last: LastPlace | null, contactId: string, now: number): string | null {
  if (!last || last.contactId === contactId) return null;
  const age = now - last.at;
  return age >= 0 && age < PLACE_MS ? last.text : null;
}

/** On a page: the same offer, for somebody I met around the time I wrote the place down. */
export function placeForPage(last: LastPlace | null, contactId: string, metAt: DateInput, now: number): string | null {
  const place = placeFor(last, contactId, now);
  return place && last && Math.abs(new Date(metAt).getTime() - last.at) < PLACE_MS ? place : null;
}

// ── Our story ─────────────────────────────────────────────────────────────────────────────

export const storyCopy = {
  title: 'Your story',
  label: (name: string) => `Your story with ${name}`,
  more: 'Show every day',
  between: 'More days in between',
  notMet: { title: 'Not met in person yet', detail: "When you meet, scan each other's code. Then you're fully connected." },
} as const;

/** What stands in the story until the server answers, so nothing under it moves: how we got connected, from the network list. */
export function storyFromContact(c: Pick<NetworkContact, 'kind' | 'connected_at'>): StoryFact[] {
  return [{ kind: c.kind === 'met' ? 'met' : 'introduced_by', at: c.connected_at, person: null, how: null }];
}

function dayWord(at: DateInput, now: Date): string {
  const days = calendarDaysAgo(at, now);
  if (days <= 0) return 'Today';
  return days === 1 ? 'Yesterday' : shortDate(at, now);
}

/** Days of one month: "Nov 3", "Nov 3, 10 and 24", "Several days in November". */
function daysWord(facts: readonly StoryFact[], now: Date): string {
  const [first, ...rest] = facts;
  if (rest.length === 0) return dayWord(first.at, now);
  if (rest.length > 2) return `Several days in ${monthLabel(first.at, now)}`;
  const [month, year] = shortDate(first.at, now).split(', ');
  const days = joinNames([month, ...rest.map((f) => String(new Date(f.at).getDate()))]);
  return year ? `${days}, ${year}` : days;
}

/** `first`: the first time the two met in person, which after a link is not the day they connected. */
function title(fact: StoryFact, name: string, first: boolean): string {
  switch (fact.kind) {
    case 'introduced_by':
      return fact.person ? `${fact.person.first_name} introduced you` : 'You were introduced';
    case 'introduced_me':
      return fact.person ? `${name} introduced you to ${fact.person.first_name}` : `${name} introduced you to someone`;
    case 'met':
      // A code opened as a link can come from anywhere: say what happened and no more.
      return fact.how === 'link' ? 'Connected by link' : 'Met in person';
    case 'met_again':
      return first ? 'Met in person' : 'Met again';
  }
}

/** Days we met again in one month share a line, unless something else happened in between. */
function byMonth(facts: readonly StoryFact[]): StoryFact[][] {
  const groups: StoryFact[][] = [];
  for (const fact of facts) {
    const last = groups[groups.length - 1];
    if (fact.kind === 'met_again' && last?.[0].kind === 'met_again' && monthKey(last[0].at) === monthKey(fact.at)) last.push(fact);
    else groups.push([fact]);
  }
  return groups;
}

/** More lines than this fold: the first one, and the last few. */
const LINES_MAX = 7;
const LINES_LAST = 4;

/**
 * The story as Timeline entries, oldest first. Before the two met the thread is dotted; a contact
 * I never met ends with how to change that. `folded`: there is more than is shown.
 */
export function storyEntries(
  facts: readonly StoryFact[],
  options: { name: string; met: boolean; all?: boolean; now?: Date },
): { entries: TimelineEntry[]; folded: boolean } {
  const { name, met, all = false, now = new Date() } = options;
  const groups = byMonth(facts);
  const firstMet = groups.findIndex(([f]) => f.kind === 'met');
  const inPerson = facts.find((f) => (f.kind === 'met' || f.kind === 'met_again') && f.how !== 'link');
  const entries = groups.map((group, i): TimelineEntry => {
    const [fact] = group;
    return {
      id: `${fact.kind}-${fact.at}-${fact.person?.id ?? ''}`,
      title: title(fact, name, fact === inPerson),
      detail: daysWord(group, now),
      open: !met || i < firstMet,
      face: fact.person?.avatar,
    };
  });
  if (!met) entries.push({ id: 'not-met', ...storyCopy.notMet, open: true });
  if (all || entries.length <= LINES_MAX) return { entries, folded: false };
  return { entries: [entries[0], { id: 'between', title: storyCopy.between }, ...entries.slice(-LINES_LAST)], folded: true };
}
