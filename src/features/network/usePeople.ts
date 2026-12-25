// People: everyone in my network, to look through and to search, on this phone alone.
import { useDeferredValue, useMemo, useState } from 'react';

import { useMyLines } from '@/features/memory/hooks';
import { countPeople } from '@/lib/format';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { createStore, useStore } from '@/lib/store';

import { peopleCopy, peopleSections, SORT_FROM, type PeopleSection, type PeopleSort } from './people';
import { useKnown, useNetworkOnFocus } from './queries';

export type PeopleModel = {
  /** 'empty': loaded, and nobody is in my network. */
  status: 'loading' | 'error' | 'empty' | 'ready';
  error: string | null;
  /** Load the list again (after an error). */
  retry: () => void;
  copy: typeof peopleCopy;
  back: () => void;
  query: string;
  setQuery: (value: string) => void;
  /** The list shows what a search found. */
  searching: boolean;
  sections: PeopleSection[];
  /** The search found nobody, or null. */
  noMatch: string | null;
  /** Said to a screen reader while searching: "3 people". */
  found: string | null;
  /** Null when there is nothing to sort: few people, or a search. */
  sort: PeopleSort | null;
  /** Always the same function, so a row that did not change is not drawn again. */
  open: (href: string) => void;
  showCode: () => void;
};

/** How this phone shows the list. */
const sortStore = createStore<PeopleSort>('recent', { persistKey: 'people-sort' });
export const setPeopleSort = (sort: PeopleSort) => sortStore.set(sort);

export function usePeople(): PeopleModel {
  const [query, setQuery] = useState('');
  const sort = useStore(sortStore);
  const network = useNetworkOnFocus();
  const contacts = useMyLines(network.data ?? NOBODY);
  // The field takes the next letter at once; the list, which a search rebuilds, follows when it can.
  const asked = useDeferredValue(query.trim());
  const searching = asked !== '';
  const known = useKnown(contacts, asked);
  const sections = useMemo(() => peopleSections(known, { query: asked, sort }), [known, asked, sort]);
  const count = sections.reduce((n, s) => n + s.data.length, 0);

  let status: PeopleModel['status'] = 'loading';
  if (network.data) status = network.data.length === 0 ? 'empty' : 'ready';
  else if (network.isError) status = 'error';

  return {
    status,
    error: status === 'error' ? errorText(network.error, 'load') : null,
    retry: () => void network.refetch(),
    copy: peopleCopy,
    back: () => nav.back(routes.network),
    query,
    setQuery,
    searching,
    sections,
    noMatch: status === 'ready' && searching && count === 0 ? peopleCopy.noMatch : null,
    found: searching && count > 0 ? countPeople(count) : null,
    sort: !searching && contacts.length >= SORT_FROM ? sort : null,
    open,
    showCode: () => nav.push(routes.meet),
  };
}

const NOBODY: never[] = [];
const open = (href: string) => nav.push(href);
