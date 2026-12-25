// "Who should Ben meet?": the people I met, with a search over names, tags and my own lines.
import { useMemo, useState } from 'react';

import { useMyLines } from '@/features/memory/hooks';
import { useNetworkQuery } from '@/features/network/queries';
import type { NetworkContact } from '@/lib/api.types';
import { errorText } from '@/lib/errors';
import { countPeople } from '@/lib/format';
import { nav, routes } from '@/lib/nav';

import { useClock } from '../inbox/useClock';
import { canIntroduce, metPeople, pairCopy, partnerSections, startedAt, waitingWith, type PartnerSection, type Start } from './pairModel';
import { useOffersQuery } from './queries';

export type PickPersonModel = {
  /** 'gone': the first one is not somebody I met. 'nobody': there is no second one yet. */
  status: 'loading' | 'error' | 'gone' | 'nobody' | 'ready';
  title: string;
  /** How it goes, for the first pick. */
  hint: string | null;
  error: string | null;
  retry: () => void;
  back: () => void;
  meet: () => void;
  query: string;
  setQuery: (value: string) => void;
  sections: PartnerSection[];
  noMatch: string | null;
  /** Said to a screen reader while searching: "3 people". */
  found: string | null;
  privateLine: string | null;
  pick: (id: string) => void;
};

const NOBODY: readonly NetworkContact[] = [];

/** `first`: the one who is known already. Without it, the first one is picked here. */
export function usePickPerson({ first: firstId, from }: { first?: string; from?: Start }): PickPersonModel {
  const network = useNetworkQuery();
  const offers = useOffersQuery();
  const people = useMyLines(network.data ?? NOBODY);
  const now = useClock();
  const [query, setQuery] = useState('');
  const person = firstId ? metPeople(people).find((c) => c.id === firstId) : undefined;
  const first = useMemo(() => (person ? { id: person.id, firstName: person.first_name } : null), [person]);
  const waiting = useMemo(() => waitingWith(offers.data ?? [], firstId ?? ''), [offers.data, firstId]);
  const sections = partnerSections({ network: people, first, waiting, query, now });
  const searching = query.trim() !== '';
  const count = sections.reduce((n, s) => n + s.rows.length, 0);

  let status: PickPersonModel['status'] = 'ready';
  if (!network.data) status = network.isError ? 'error' : 'loading';
  else if (firstId && !first) status = 'gone';
  else if (!canIntroduce(network.data)) status = 'nobody';

  return {
    status,
    title: status === 'nobody' || (firstId && !first) ? pairCopy.fallbackTitle : first ? pairCopy.pickSecond(first.firstName) : pairCopy.pickFirst,
    hint: status === 'ready' && !first ? pairCopy.pickHint : null,
    error: status === 'error' ? errorText(network.error, 'load') : status === 'gone' ? errorText({ code: 'not_allowed' }, 'person') : null,
    retry: () => void network.refetch(),
    back: () => nav.back(startedAt(from, firstId)),
    meet: () => nav.dismissTo(routes.meet),
    query,
    setQuery,
    sections,
    noMatch: searching && count === 0 ? pairCopy.noMatch : null,
    found: searching && count > 0 ? countPeople(count) : null,
    privateLine: metPeople(people).some((c) => c.note) ? pairCopy.private : null,
    pick: (id) => nav.push(routes.introduce(firstId ? { first: firstId, second: id, from } : { first: id, from })),
  };
}
