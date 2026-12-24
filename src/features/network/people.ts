// People: everyone in my network as a list, in the order and the groups the person chose. Pure.
import { sentences } from '@/features/inbox/model';
import { excerpt, fold, searchPeople, type FoundIn } from '@/features/memory/search';
import type { DirectMatch, NetworkContact } from '@/lib/api.types';
import { monthKey, monthLabel } from '@/lib/format';
import { routes } from '@/lib/routes';
import { formatTagLine } from '@/lib/tags';

import { networkCopy, whyTags } from './model';

export type PeopleSort = 'recent' | 'name';

export const peopleCopy = {
  title: 'People',
  back: 'Back to Network',
  placeholder: 'Find by name, tag or private line',
  /** At large text and on a narrow phone, where the longer one would be cut. */
  placeholderShort: 'Find someone',
  searchLabel: 'Find someone by name, tag or your private line about them',
  noMatch: 'Nothing in names, tags or your private lines.',
  sortLabel: 'Order of the list',
  introduced: 'Introduced to you',
  empty: { title: 'No connections yet', body: "Meet someone in person and scan each other's code." },
  showCode: networkCopy.empty.showCode,
} as const;

export const sortSegments = [
  { key: 'recent', label: 'Recently met' },
  { key: 'name', label: 'Name' },
] as const satisfies readonly { key: PeopleSort; label: string }[];

/** With fewer people the whole list is in view, and there is nothing to sort. */
export const SORT_FROM = 6;

/** Somebody of my network, with their own sentence where this phone has read their page. */
export type Known = NetworkContact & { sentence?: string | null };

/** One person in People, and in a search's "Already connected". */
export type PersonRowVM = {
  id: string;
  firstName: string;
  face: number;
  /** Introduced, not met: the dashed ring (Avatar weakTie). "Introduced by Sam" always stands with it. */
  weakTie: boolean;
  /** Their tags, or "Introduced by Sam"; in a search, what matched of them. Two lines. */
  subtitle: string;
  /** One line more: my own about them (`mine`: drawn with a lock), or what tells two people of one name apart. */
  aside: { text: string; mine: boolean } | null;
  accessibilityLabel: string;
  /** Where tapping the row (or the name) goes: /person/<id> or /intro/<id>. */
  href: string;
};

export type PeopleSection = { key: string; title: string | null; data: PersonRowVM[] };

type Shown = { person: Known; in: FoundIn; matched?: readonly string[] };

/** "Met in October", with the year when it was another one. */
const metIn = (at: string, now: Date) => `Met in ${monthLabel(at, now).replace(` ${now.getFullYear()}`, '')}`;

/**
 * A list of people as rows. Two who share a first name are told apart by my line about them, or by
 * when we met, unless the list says that already (`byMonth`).
 */
function rows(found: readonly Shown[], query: string, now: Date, byMonth = false): PersonRowVM[] {
  const called = new Map<string, number>();
  for (const { person } of found) called.set(fold(person.first_name), (called.get(fold(person.first_name)) ?? 0) + 1);
  return found.map(({ person: c, in: where, matched }): PersonRowVM => {
    const weakTie = c.kind === 'introduced';
    const theirs = where === 'tag' || where === 'sentence';
    const why = where === 'sentence' && c.sentence ? excerpt(c.sentence, query) : formatTagLine(query ? whyTags(c.tags, query, matched) : c.tags);
    const by = weakTie && c.introduced_by_name ? `Introduced by ${c.introduced_by_name}` : null;
    const shared = (called.get(fold(c.first_name)) ?? 0) > 1;

    let aside: PersonRowVM['aside'] = null;
    if (c.note) aside = { text: where === 'note' ? excerpt(c.note, query) : c.note, mine: true };
    else if (by && theirs) aside = { text: by, mine: false };
    else if (shared && !weakTie && !byMonth) aside = { text: metIn(c.connected_at, now), mine: false };

    let subtitle = why;
    // The dashed ring always comes with its words.
    if (by && aside?.text !== by) subtitle = theirs ? `${by}. ${why}` : by;
    return {
      id: c.id,
      firstName: c.first_name,
      face: c.avatar,
      weakTie,
      subtitle,
      aside,
      accessibilityLabel: sentences([c.first_name, subtitle, aside ? `${aside.mine ? 'Your private line: ' : ''}${aside.text}` : '']),
      href: weakTie ? routes.intro(c.id) : routes.person(c.id),
    };
  });
}

const everyone = (people: readonly Known[]): Shown[] => people.map((person) => ({ person, in: 'name' }));

const newest = (a: NetworkContact, b: NetworkContact) => Date.parse(b.connected_at) - Date.parse(a.connected_at);

/**
 * - a search: one list, by where the words were found.
 * - recent: the people I met under the month I met them, the newest first, then the contacts I was
 *   introduced to and have not met.
 * - name: one list from A to Z.
 */
export function peopleSections(
  contacts: readonly Known[],
  options: { query: string; sort: PeopleSort; now?: Date },
): PeopleSection[] {
  const { sort, now = new Date() } = options;
  const query = options.query.trim();
  if (contacts.length === 0) return [];
  if (query) {
    const data = rows(searchPeople(contacts, query), query, now);
    return data.length > 0 ? [{ key: 'found', title: null, data }] : [];
  }
  if (sort === 'name') {
    const byName = [...contacts].sort((a, b) => a.first_name.localeCompare(b.first_name) || newest(a, b));
    return [{ key: 'all', title: null, data: rows(everyone(byName), '', now) }];
  }
  const months = new Map<string, NetworkContact[]>();
  for (const c of contacts.filter((p) => p.kind === 'met').sort(newest)) {
    const key = monthKey(c.connected_at);
    months.set(key, [...(months.get(key) ?? []), c]);
  }
  const sections: PeopleSection[] = [...months].map(([key, met]) => ({
    key,
    title: monthLabel(met[0].connected_at, now),
    data: rows(everyone(met), '', now, true),
  }));
  const introduced = contacts.filter((p) => p.kind === 'introduced').sort(newest);
  if (introduced.length > 0) sections.push({ key: 'introduced', title: peopleCopy.introduced, data: rows(everyone(introduced), '', now) });
  return sections;
}

/**
 * For the search on Network, "Already connected": my own people found on this phone, then those whom
 * only the server's tags found (`direct`).
 */
export function findMine(contacts: readonly Known[], query: string, direct: readonly DirectMatch[] = [], now = new Date()): PersonRowVM[] {
  const here: Shown[] = searchPeople(contacts, query);
  const found = new Set(here.map((f) => f.person.id));
  // Somebody who is not in my list yet came a moment ago.
  const just = { connected_at: now.toISOString(), last_active_at: now.toISOString(), closeness_rank: null, note: null };
  const more = direct
    .filter((d) => !found.has(d.id))
    .map((d): Shown => ({ person: contacts.find((c) => c.id === d.id) ?? { ...d, ...just }, in: 'tag', matched: d.matched_tags }));
  return rows([...here, ...more], query, now);
}
