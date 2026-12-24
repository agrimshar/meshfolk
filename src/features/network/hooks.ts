// Network: the bloom, search and the Ask popup.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useNetwork()             Network: status, my face, the map's people, where a tap goes, words.
// useNextStep()            The one card over the map: ./useNextStep.ts.
// useThreads()             The threads between people I introduced: ./useThreads.ts.
// useNetworkSearch()       The search bar and its results: ./useNetworkSearch.ts.
// useKeep(), useKeptAsks() "Keep looking", and the screen of the asks I keep.
// usePeople()              People: ./usePeople.ts.
// Asking (useAskPopup, useAskButton, useAskStatus): ./useAsk.ts.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMemo } from 'react';

import { useSession } from '@/features/auth/session';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';

import { bloom, networkCopy, type Bloom } from './model';
import { useKeptAsksQuery, useNetworkOnFocus } from './queries';

export type { AskState, AskTarget } from './askModel';
export type { Bloom, BloomPerson, DirectRowVM, PersonRowVM, ThroughRowVM } from './model';
export { useAskButton, useAskPopup } from './useAsk';
export { useKeep, useKeptToast } from './useKeep';
export { useKeptAsks } from './useKeptAsks';
export { useNetworkSearch, type NetworkSearchModel, type NoMatchModel } from './useNetworkSearch';
export { useNextStep, type NextStepModel } from './useNextStep';
export { useThreads } from './useThreads';

export type NetworkModel = {
  status: 'loading' | 'error' | 'empty' | 'ready';
  myFace: number;
  bloom: Bloom;
  openPerson: (id: string) => void;
  openProfile: () => void;
  openAllPeople: () => void;
  /** Meet, with my code. */
  showCode: () => void;
  /** I keep an ask already: to the screen of those. Null: none yet. */
  openKept: (() => void) | null;
  copy: typeof networkCopy;
  error: string | null;
  retry: () => void;
};

export function useNetwork(): NetworkModel {
  const { profile } = useSession();
  const query = useNetworkOnFocus();
  const contacts = query.data;
  const kept = useKeptAsksQuery();
  const view = useMemo(() => bloom(contacts ?? []), [contacts]);

  let status: NetworkModel['status'] = 'loading';
  if (contacts) status = contacts.length === 0 ? 'empty' : 'ready';
  else if (query.isError) status = 'error';

  return {
    status,
    myFace: profile?.avatar ?? 0,
    bloom: view,
    openPerson: (id) => {
      const contact = contacts?.find((c) => c.id === id);
      nav.push(contact?.kind === 'introduced' ? routes.intro(id) : routes.person(id));
    },
    openProfile: () => nav.push(routes.profile),
    openAllPeople: () => nav.push(routes.people),
    showCode: () => nav.push(routes.meet),
    openKept: (kept.data?.length ?? 0) > 0 ? () => nav.push(routes.asks) : null,
    copy: networkCopy,
    error: query.isError && !contacts ? errorText(query.error, 'load') : null,
    retry: () => void query.refetch(),
  };
}
