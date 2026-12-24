// "Ask someone else": the same words to another person I have met. Pure.
import { searchPeople } from '@/features/memory/search';
import { askAgainAt, askState, type AskState } from '@/features/network/askModel';
import type { AskStatus, NetworkContact, SearchResult } from '@/lib/api.types';
import { clock12, laterSpoken, peopleCanHelp } from '@/lib/format';
import { formatTagLine } from '@/lib/tags';

import { sentences } from './model';

export const someoneCopy = {
  titleElse: 'Who else could help?',
  title: 'Who could help?',
  back: 'Back',
  words: 'Your words',
  placeholder: 'Find by name, tag or note',
  searchLabel: 'Find someone by name, tag or your note about them',
  matches: 'May be able to help',
  others: 'Everyone else you met',
  everyone: 'Everyone you met',
  private: 'Only you see your notes.',
  noMatch: 'Nothing in names, tags or your notes.',
  asked: 'Asked, waiting',
  empty: { title: 'Nobody else yet', body: 'Meet someone in person, then you can ask them too.', action: 'Meet someone' },
} as const;

/** The same words for another person: "Hi Sam, I need…" becomes "Hi Dev, I need…". */
export function readdress(message: string, from: string, to: string): string {
  const name = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return message.replace(new RegExp(`^(\\s*(?:hi|hey|hello|dear)\\s+)${name}(?=[\\s,!.:]|$)`, 'iu'), (_all, greeting: string) => `${greeting}${to}`);
}

export type SomeoneRowVM = {
  id: string;
  firstName: string;
  face: number;
  /** "Knows 2 people who may help", else their tags. */
  line: string;
  note: string | null;
  /** Why I cannot ask them now, or null. */
  held: string | null;
  state: AskState;
  accessibilityLabel: string;
};

export type SomeoneSection = { key: 'matches' | 'others' | 'found'; title: string | null; rows: SomeoneRowVM[] };

/** "2 people can help" as a fact about words, not about people: "Knows 2 people who may help". */
function knows(count: number): string {
  return `Knows ${peopleCanHelp(count).replace(/ can help$/, '')} who may help`;
}

/**
 * Everyone I met and may ask, without `except` (the one I asked already): first those who fit the
 * words themselves or know someone who does (searchNetwork's order), then the rest. A search is
 * one list over all of them.
 */
export function someoneSections(input: {
  contacts: readonly NetworkContact[];
  found: SearchResult | undefined;
  query: string;
  except: string | null;
  status: AskStatus | undefined;
  now: Date;
}): SomeoneSection[] {
  const { contacts, found, query, except, status, now } = input;
  const through = new Map((found?.through ?? []).map((t) => [t.mutual.id, t.count]));
  const fits = new Set((found?.direct ?? []).map((d) => d.id));
  const met = contacts.filter((c) => c.kind === 'met' && c.id !== except);
  const row = (c: NetworkContact): SomeoneRowVM => {
    const state = askState(status, c.id, now);
    const again = state.kind === 'cooldown' ? askAgainAt(state.until) : null;
    const held = again ? `Ask again at ${clock12(again)}` : state.kind === 'asked' ? someoneCopy.asked : null;
    const spoken = again ? `Ask again at ${laterSpoken(again, now)}` : (held ?? '');
    const count = through.get(c.id);
    const line = !fits.has(c.id) && count ? knows(count) : formatTagLine(c.tags);
    return {
      id: c.id,
      firstName: c.first_name,
      face: c.avatar,
      line,
      note: c.note,
      held,
      state,
      accessibilityLabel: sentences([`Ask ${c.first_name}`, line, c.note ? `Your note: ${c.note}` : '', spoken]),
    };
  };
  if (query.trim()) {
    const rows = searchPeople(met, query).map((f) => row(f.person));
    return rows.length > 0 ? [{ key: 'found', title: null, rows }] : [];
  }
  const order = [...fits, ...[...through.keys()].filter((id) => !fits.has(id))];
  const matches = order.flatMap((id) => met.find((c) => c.id === id) ?? []);
  const others = met.filter((c) => !order.includes(c.id));
  return [
    ...(matches.length > 0 ? [{ key: 'matches' as const, title: someoneCopy.matches, rows: matches.map(row) }] : []),
    ...(others.length > 0
      ? [{ key: 'others' as const, title: matches.length > 0 ? someoneCopy.others : someoneCopy.everyone, rows: others.map(row) }]
      : []),
  ];
}
