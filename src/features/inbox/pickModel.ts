// Picking whom to introduce, and the words of the introduction. Pure.
//
// "Private line" is what only I read, "note" is what others read, on every screen. My private line
// about a person helps me choose. It is shown to me beside them and goes nowhere else: never into
// the note they read, never to the AI that drafts it.
import { searchPeople } from '@/features/memory/search';
import type { VouchCandidate } from '@/lib/api.types';
import { joinNames, possessive } from '@/lib/format';
import { formatTagLine } from '@/lib/tags';

import { personVM, sentences, type PersonVM } from './model';
import { answerBefore } from './when';

/** One ask, three people at most: submit_vouch and can_add keep the same number. */
export const MAX_PICKS = 3;

export const pickCopy = {
  back: 'Back to Inbox',
  /** Until the ask is read. */
  fallbackTitle: 'Who could help?',
  nobody: 'Nobody to introduce yet',
  meet: 'Show my code',
  placeholder: 'Find by name, tag or private line',
  /** At large text, where the long one would be cut. */
  placeholderShort: 'Find someone',
  searchLabel: 'Find someone by name, tag or your private line about them',
  matches: 'May be able to help',
  others: 'Everyone else you met',
  everyone: 'Everyone you met',
  /** Under the list, when at least one person has a line. */
  private: 'Only you see your private lines.',
  noMatch: 'Nothing in names, tags or your private lines.',
  done: 'Continue',
  gone: 'This ask is closed, or you already answered it.',
} as const;

/** `more`: somebody is picked or introduced already. */
export const pickTitle = (requester: string, more = false) => `Who ${more ? 'else ' : ''}could help ${requester}?`;

/** Nobody fits today, and there is still time. */
export function nobodyFits(answerBy: string | null, now: Date): string | null {
  return answerBy ? `If you meet someone ${answerBefore(answerBy, now)}, they show up here.` : null;
}

export type PickRowVM = PersonVM & {
  /** "Fundraising, Angel investing", those that fit the ask first. */
  line: string;
  /** My private line. */
  note: string | null;
  held: null;
  accessibilityLabel: string;
};

function pickRow(c: VouchCandidate): PickRowVM {
  const line = formatTagLine([...c.matched_tags, ...c.tags.filter((t) => !c.matched_tags.includes(t))]);
  return {
    ...personVM(c),
    line,
    note: c.note,
    held: null,
    accessibilityLabel: sentences([c.first_name, line, c.note ? `Your private line: ${c.note}` : '']),
  };
}

export type PickSection = { key: 'matches' | 'others' | 'found'; title: string | null; rows: PickRowVM[] };

/** Those whose tags fit first, then everyone else I met. A search is one list over both. */
export function pickSections(candidates: readonly VouchCandidate[], query: string, picked: readonly string[] = []): PickSection[] {
  const free = candidates.filter((c) => !picked.includes(c.id));
  if (query.trim()) {
    const rows = searchPeople(free, query).map((f) => pickRow(f.person));
    return rows.length > 0 ? [{ key: 'found', title: null, rows }] : [];
  }
  const matches = free.filter((c) => c.match).map(pickRow);
  const others = free.filter((c) => !c.match).map(pickRow);
  return [
    ...(matches.length > 0 ? [{ key: 'matches' as const, title: pickCopy.matches, rows: matches }] : []),
    ...(others.length > 0 ? [{ key: 'others' as const, title: matches.length > 0 || picked.length > 0 ? pickCopy.others : pickCopy.everyone, rows: others }] : []),
  ];
}

/**
 * The confirm: who will read what, and what a yes or a no does. The note opens the chat of three, so
 * the one it is about reads it too: said here, before it is sent.
 */
export function introduceCopy(requester: string, people: readonly string[]) {
  const names = joinNames(people);
  return {
    title: `Introduce ${requester} to ${names}?`,
    body:
      people.length > 1
        ? `Each sees ${possessive(requester)} name and picture, what ${requester} wrote and only their own note. Every yes opens a chat for three with that note in it, so ${requester} reads it too. If not, nobody is told.`
        : `${names} sees ${possessive(requester)} name and picture, what ${requester} wrote and your note. If ${names} says yes, a chat for the three of you opens with your note, so ${requester} reads it too. If not, nobody is told.`,
    fieldLabel: (person: string) => `Your note to ${person}, drafted for you. Edit it freely.`,
    remove: (person: string) => `Remove ${person}`,
    confirm: `Introduce ${requester}`,
    another: 'Add another',
  };
}

/** The note before the AI's, and without it: true for anyone I met. */
export function fallbackNote(requester: string, person: string): string {
  return `${person}, meet ${requester}. We met in person, and I think you two should talk.`;
}

/** The confirm, once the server has it: what stands in it for a moment, and what a screen reader hears. */
export function sentCopy(people: readonly string[]) {
  const who = people.length === 1 ? people[0] : 'someone';
  return {
    title: `Sent to ${joinNames(people)}`,
    body: `You'll hear ${people.length === 1 ? 'if' : 'when'} ${who} says yes. If not, nobody is told.`,
  };
}

/** Without a network. */
export const savedToast = "Saved. It sends when you're back online.";
