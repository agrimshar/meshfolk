// People: everyone in my network as a list, in the order and the groups the person chose. Pure.
import { excerpt, searchPeople, type FoundIn } from '@/features/memory/search';
import type { NetworkContact } from '@/lib/api.types';
import { monthKey, monthLabel } from '@/lib/format';
import { formatTagLine } from '@/lib/tags';

import { networkCopy, personRow, whyTags, type MineFound, type PersonRowVM } from './model';

export type PeopleSort = 'recent' | 'name';

export const peopleCopy = {
  title: 'People',
  back: 'Back to Network',
  placeholder: 'Find by name, tag or note',
  /** At large text, where the longer one would be cut. */
  placeholderShort: 'Find someone',
  searchLabel: 'Find someone by name, tag or your note about them',
  noMatch: 'Nothing in names, tags or your notes.',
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

export type PeopleRowVM = PersonRowVM & {
  /** My own words get two lines; tags one. */
  lines: 1 | 2;
};

export type PeopleSection = { key: string; title: string | null; data: PeopleRowVM[] };

/** Under the name: my note when there is one, else their tags or who introduced us; in a search, what matched. */
function row(c: NetworkContact, found: FoundIn = 'name', query = ''): PeopleRowVM {
  const base = personRow(c);
  const plain = (subtitle: string): PeopleRowVM => ({
    ...base,
    subtitle,
    lines: 1,
    accessibilityLabel: subtitle ? `${c.first_name}. ${subtitle}` : c.first_name,
  });
  const why = () => plain(formatTagLine(whyTags(c.tags, query)));
  if (found === 'tag') return why();
  if (found === 'introducer' || !c.note) return query && c.kind === 'met' ? why() : plain(base.subtitle);
  const note = found === 'note' ? excerpt(c.note, query) : c.note;
  // The dashed ring always comes with its words.
  const by = c.kind === 'introduced' && c.introduced_by_name ? `Introduced by ${c.introduced_by_name}. ` : '';
  return { ...base, subtitle: by + note, lines: 2, accessibilityLabel: `${c.first_name}. ${by}Your note: ${note}` };
}

const newest = (a: NetworkContact, b: NetworkContact) => Date.parse(b.connected_at) - Date.parse(a.connected_at);

/**
 * - a search: one list, by where the words were found.
 * - recent: the people I met under the month I met them, the newest first, then the contacts I was
 *   introduced to and have not met.
 * - name: one list from A to Z.
 */
export function peopleSections(
  contacts: readonly NetworkContact[],
  options: { query: string; sort: PeopleSort; now?: Date },
): PeopleSection[] {
  const { sort, now = new Date() } = options;
  const query = options.query.trim();
  if (contacts.length === 0) return [];
  if (query) {
    const data = searchPeople(contacts, query).map((f) => row(f.person, f.in, query));
    return data.length > 0 ? [{ key: 'found', title: null, data }] : [];
  }
  if (sort === 'name') {
    const byName = [...contacts].sort((a, b) => a.first_name.localeCompare(b.first_name) || newest(a, b));
    return [{ key: 'all', title: null, data: byName.map((c) => row(c)) }];
  }
  const sections: PeopleSection[] = [];
  for (const c of contacts.filter((p) => p.kind === 'met').sort(newest)) {
    const key = monthKey(c.connected_at);
    const last = sections[sections.length - 1];
    if (last?.key === key) last.data.push(row(c));
    else sections.push({ key, title: monthLabel(c.connected_at, now), data: [row(c)] });
  }
  const introduced = contacts.filter((p) => p.kind === 'introduced').sort(newest);
  if (introduced.length > 0) sections.push({ key: 'introduced', title: peopleCopy.introduced, data: introduced.map((c) => row(c)) });
  return sections;
}

/** For the search on Network: my own people who match, as rows, with where the words were found. */
export function findMine(contacts: readonly NetworkContact[], query: string): MineFound[] {
  return searchPeople(contacts, query).map((f) => ({ row: row(f.person, f.in, query), in: f.in }));
}
