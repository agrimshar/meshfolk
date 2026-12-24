// Introducing two people I met: whom to pick, and one line to each. Pure.
//
// My private line about a person helps me choose and goes nowhere else: never into what they read.
import { fold, searchPeople } from '@/features/memory/search';
import type { InboxIntroduction, NetworkContact } from '@/lib/api.types';
import { INTRODUCTION_NOTE_MAX } from '@/lib/contract/introduce';
import { tidy } from '@/lib/format';
import { routes } from '@/lib/routes';
import { formatTagLine } from '@/lib/tags';

import { sentences } from '../inbox/model';
import type { PickablePerson } from '../inbox/PeoplePicker';
import { closesLine } from '../inbox/when';

export const NOTE_MAX = INTRODUCTION_NOTE_MAX;

export const pairCopy = {
  /** On the page of somebody I met. */
  entry: (name: string) => `Introduce ${name} to someone`,
  back: 'Back',
  pickFirst: 'Who do you want to introduce?',
  /** Under the first question, for whoever did not start on a person's page. */
  pickHint: 'Pick two people who would get along. You write one line to each.',
  pickSecond: (name: string) => `Who should ${name} meet?`,
  fallbackTitle: 'Introduce two people',
  placeholder: 'Find by name, tag or private line',
  /** At large text the other one is cut. */
  placeholderShort: 'Find someone',
  searchLabel: 'Find someone by name, tag or your private line about them',
  noMatch: 'Nothing in names, tags or your private lines.',
  private: 'Only you see your private lines.',
  /** These two wait already: neither of them has to have heard of the other yet. */
  waiting: 'Already asked.',

  write: 'Write one line to each',
  hint: 'They learn who it is when both say yes. Leave out names and details that give it away.',
  /** Marked as one: the same words, written, would look alike, and they are sent. */
  example: 'For example: You both restore old bikes',
  to: (name: string) => `To ${name}`,
  fieldLabel: (name: string) => `Your line to ${name}`,
  same: (name: string) => `Use your line to ${name}`,
  check: 'Check what they see',

  see: 'What each will see',
  /** Over both cards: that this is all of it, and what a yes opens, with my words in it. */
  outcome: 'This is all they see until both say yes. Then a chat with both lines opens for the three of you.',
  sees: (name: string) => `${name} sees`,
  ask: 'Ask them both',
  asked: "Asked them both. You'll hear when they both say yes.",
} as const;

export const metPeople = (network: readonly NetworkContact[]) => network.filter((c) => c.kind === 'met');

/** The entry points show from two people on: before that there is nobody to introduce. */
export const canIntroduce = (network: readonly NetworkContact[]) => metPeople(network).length >= 2;

/** Where it began, when that was not the page of the first one. */
export type Start = 'people' | 'list';

/** It ends where it began, and so does Back from the first step. */
export function startedAt(from: Start | undefined, first?: string): string {
  if (from === 'people') return routes.people;
  return first && !from ? routes.person(first) : routes.introductions;
}

/** Whom I already introduced to `first`, by introducing two people, while it waits: until when. */
export function waitingWith(offers: readonly InboxIntroduction[], first: string): Map<string, string> {
  const until = new Map<string, string>();
  for (const o of offers) {
    if (o.role !== 'introducer' || o.status !== 'waiting') continue;
    const ids = (o.people ?? []).map((p) => p.person?.id);
    const other = ids.includes(first) ? ids.find((id) => id && id !== first) : undefined;
    if (other) until.set(other, o.closes_at);
  }
  return until;
}

export type PartnerSection = { key: 'everyone' | 'found'; title: null; rows: PickablePerson[] };

/** Everyone I met but `first`, in the order of my network; a search looks at names, tags and my lines. */
export function partnerSections(input: {
  network: readonly NetworkContact[];
  first: { id: string; firstName: string } | null;
  waiting: ReadonlyMap<string, string>;
  query: string;
  now: Date;
}): PartnerSection[] {
  const { first, waiting, query, now } = input;
  const people = metPeople(input.network).filter((c) => c.id !== first?.id);
  const found = query.trim() ? searchPeople(people, query).map((f) => f.person) : people;
  if (found.length === 0) return [];
  const rows = found.map((c): PickablePerson => {
    const line = formatTagLine(c.tags);
    const until = waiting.get(c.id);
    const held = until ? `${pairCopy.waiting} ${closesLine(until, now)}` : null;
    return {
      id: c.id,
      firstName: c.first_name,
      face: c.avatar,
      line,
      note: c.note,
      held,
      accessibilityLabel: sentences([c.first_name, line, c.note ? `Your private line: ${c.note}` : '', held ?? '']),
    };
  });
  return [{ key: query.trim() ? 'found' : 'everyone', title: null, rows }];
}

const SPECIAL = /[.*+?^${}()|[\]\\]/g;

const words = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u);

/**
 * The line names the person it is hidden from. Only what is certain: the first part of their name as
 * a whole word, written with its capital. The server looks closer (introduce_two, names_the_other).
 * A word that is in the reader's own name too gives nothing away: two people of one name, say.
 */
export function namesTheOther(line: string, reader: string, other: string): boolean {
  const [name = ''] = other.trim().split(/\s+/);
  if (name.length < 2 || words(name).every((w) => words(reader).includes(w))) return false;
  const start = name[0].toUpperCase() + name.slice(1);
  return new RegExp(`(?<![\\p{L}\\p{N}])${start.replace(SPECIAL, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(line);
}

/** After the server found a name: whose, however it is written. "will" may be a word, so never before. */
function mayNameTheOther(line: string, reader: string, other: string): boolean {
  const readers = words(reader);
  return words(other).some((w) => w.length > 1 && !readers.includes(w) && words(line).includes(w));
}

export type Line = { id: string; firstName: string; text: string };

/**
 * What is wrong with a line, or null. Asked when the person goes on, not while they write.
 * `named`: the server refused these very lines, because one of them names the other person.
 */
export function lineError(line: Line, other: Line, named = false): string | null {
  if (!tidy(line.text)) return tidy(other.text) ? `Write a line to ${line.firstName} too.` : `Write a line to ${line.firstName}.`;
  if ((named ? mayNameTheOther : namesTheOther)(line.text, line.firstName, other.firstName)) {
    return `Leave out ${other.firstName}'s name. ${line.firstName} learns it when both say yes.`;
  }
  return null;
}

/** One draft for two people, whichever was picked first. */
export const pairKey = (a: string, b: string) => [a, b].sort().join(':');
