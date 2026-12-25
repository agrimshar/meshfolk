// "Ask someone else": the same words to another person I have met. Pure.
import { searchPeople } from '@/features/memory/search';
import { askAgainLine, askCopy, askState, mayKnow, type AskState } from '@/features/network/askModel';
import { keptCopy } from '@/features/network/keptModel';
import type { AskStatus, NetworkContact, SearchResult } from '@/lib/api.types';
import { formatTagLine } from '@/lib/tags';

import { sentences } from './model';

export const someoneCopy = {
  titleElse: 'Who else could help?',
  title: 'Who could help?',
  back: 'Back',
  words: 'Your words',
  placeholder: 'Find by name, tag or private line',
  /** At large text, where the long one would be cut. */
  placeholderShort: 'Find someone',
  searchLabel: 'Find someone by name, tag or your private line about them',
  matches: 'May be able to help',
  others: 'Everyone else you met',
  everyone: 'Everyone you met',
  private: 'Only you see your private lines.',
  noMatch: 'Nothing in names, tags or your private lines.',
  /** Nobody can be asked right now, and there are words to keep: the way on. */
  allHeld: { line: "Keep looking, and you'll hear when someone else may be able to help.", action: 'Keep looking', see: keptCopy.title },
  empty: { title: 'Nobody else yet', body: 'Meet someone in person, then you can ask them too.', action: 'Show my code' },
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
  /** "May know 2 people who can help", else their tags. */
  line: string;
  note: string | null;
  /** Why I cannot ask them now, or null. */
  held: string | null;
  state: AskState;
  accessibilityLabel: string;
};

export type SomeoneSection = { key: 'matches' | 'others' | 'found'; title: string | null; rows: SomeoneRowVM[] };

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
    const held = state.kind === 'cooldown' ? askAgainLine(state.until, now) : state.kind === 'asked' ? askCopy.asked : null;
    const count = through.get(c.id);
    // Under the name, so without it: "May know 2 people who can help".
    const line = !fits.has(c.id) && count ? mayKnow(count).replace(/^m/, 'M') : formatTagLine(c.tags);
    return {
      id: c.id,
      firstName: c.first_name,
      face: c.avatar,
      line,
      note: c.note,
      held,
      state,
      accessibilityLabel: sentences([`Ask ${c.first_name}`, line, c.note ? `Your private line: ${c.note}` : '', held ?? '']),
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
