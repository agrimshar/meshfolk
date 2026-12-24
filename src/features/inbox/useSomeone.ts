// "Ask someone else", and "Ask someone": the people I met, and my words.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useMyLines } from '@/features/memory/hooks';
import type { AskTarget } from '@/features/network/askModel';
import { useNetworkQuery } from '@/features/network/queries';
import { useAskStatus } from '@/features/network/useAsk';
import type { NetworkContact } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { countPeople } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { createStore, useStore } from '@/lib/store';

import { askPreview } from './model';
import { useInboxQuery, usePastQuery } from './queries';
import { readdress, someoneCopy, someoneSections, type SomeoneSection } from './someoneModel';

/** Words that come from somewhere else than one of my asks: a search on Network that found nobody. */
const wordsStore = createStore<{ message: string; tags: string[] } | null>(null);

/** Opens "Who could help?" with these words kept. Network: "Ask someone anyway". */
export function askSomeone(words: { message: string; tags: string[] }) {
  wordsStore.set(words);
  nav.push(`${routes.askSomeone}?words=kept`);
}

export type SomeoneModel = {
  status: 'loading' | 'error' | 'empty' | 'ready';
  copy: typeof someoneCopy;
  title: string;
  /** The words that go along, or null when there are none yet. */
  words: string | null;
  error: string | null;
  retry: () => void;
  back: () => void;
  meet: () => void;
  query: string;
  setQuery: (value: string) => void;
  sections: SomeoneSection[];
  noMatch: string | null;
  found: string | null;
  privateLine: string | null;
  pick: (id: string) => void;
  /** The Ask popup is open for this person. */
  target: AskTarget | null;
  close: () => void;
};

const NOBODY: readonly NetworkContact[] = [];

/** `from`: one of my asks, whose words come along. `kept`: words handed over by askSomeone(). */
export function useSomeone({ from, kept }: { from?: string; kept: boolean }): SomeoneModel {
  const network = useNetworkQuery();
  const inbox = useInboxQuery();
  const past = usePastQuery(from !== undefined);
  const { status: limits, now } = useAskStatus();
  const handed = useStore(wordsStore);
  const ask = from ? (inbox.data?.find((r) => r.id === from) ?? past.data?.find((r) => r.id === from)) : undefined;
  const words = ask ? { message: ask.message, tags: ask.tags } : kept ? handed : null;
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<AskTarget | null>(null);
  const contacts = useMyLines(network.data ?? NOBODY);
  // Who fits: by the ask's tags and by its words. The tags alone miss people: search never names a
  // tag that one person alone holds, so an ask cannot carry it.
  const text = words?.message ?? '';
  const tags = words?.tags ?? [];
  const found = useQuery({
    queryKey: queryKeys.search(text, tags),
    queryFn: ({ signal }) => api.searchNetwork({ ...(text ? { text } : null), ...(tags.length > 0 ? { tags } : null) }, { signal }),
    enabled: words !== null && (text !== '' || tags.length > 0),
  });
  const except = ask?.mutual.id ?? null;
  const sections = someoneSections({ contacts, found: found.data, query, except, status: limits, now });
  const anyone = contacts.some((c) => c.kind === 'met' && c.id !== except);
  const searching = query.trim() !== '';
  const count = sections.reduce((n, s) => n + s.rows.length, 0);
  // With words, the order depends on who fits: wait for it, so nobody jumps under a finger.
  const waiting = !network.data || (words !== null && found.isLoading) || (from !== undefined && !ask && (inbox.isLoading || past.isLoading));
  let status: SomeoneModel['status'] = 'ready';
  if (network.isError && !network.data) status = 'error';
  else if (waiting) status = 'loading';
  else if (!anyone) status = 'empty';

  return {
    status,
    copy: someoneCopy,
    title: ask ? someoneCopy.titleElse : someoneCopy.title,
    words: ask ? askPreview(ask.message, ask.mutual.first_name) : (words?.message ?? null),
    error: status === 'error' ? errorText(network.error, 'load') : null,
    retry: () => void network.refetch(),
    back: () => nav.back(routes.inboxRequests),
    meet: () => nav.push(routes.meet),
    query,
    setQuery,
    sections,
    noMatch: status === 'ready' && searching && count === 0 ? someoneCopy.noMatch : null,
    found: searching && count > 0 ? countPeople(count) : null,
    privateLine: contacts.some((c) => c.kind === 'met' && c.note) ? someoneCopy.private : null,
    pick: (id) => {
      const person = contacts.find((c) => c.id === id);
      if (!person) return;
      setTarget({
        mutual: { id: person.id, firstName: person.first_name, face: person.avatar },
        count: null,
        ask: '',
        tags,
        message: words ? (ask ? readdress(words.message, ask.mutual.first_name, person.first_name) : words.message) : undefined,
      });
    },
    target,
    close: () => setTarget(null),
  };
}
