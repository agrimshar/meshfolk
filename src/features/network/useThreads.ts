// The threads between people I introduced to each other, for the map. Each draws itself once on this
// phone; which ones have been seen is kept here and cleared at sign-out.
import { useIsFocused } from 'expo-router';
import { useCallback, useMemo } from 'react';

import type { NetworkJoin } from '@/components';
import { useAnyPopupOpen } from '@/components/openPopups';
import { useIntroductionsQuery } from '@/features/introduce/queries';
import { createStore, useStore } from '@/lib/store';

import { joinKey, threads } from './model';

const seenStore = createStore<string[]>([], { persistKey: 'threads-seen' });
/** The server gives the 6 newest: more than that need not be remembered. */
const REMEMBERED = 24;

/** `covered`: something lies over the map. A new thread waits until I can see it being drawn. */
export function useThreads(covered: boolean): { joins: NetworkJoin[]; onJoinDrawn: (join: NetworkJoin) => void } {
  const made = useIntroductionsQuery().data?.threads;
  const seen = useStore(seenStore);
  const popup = useAnyPopupOpen();
  const inFront = useIsFocused();
  const waits = covered || popup || !inFront;
  const joins = useMemo(() => threads(made ?? [], seen).filter((join) => !(join.fresh && waits)), [made, seen, waits]);
  const onJoinDrawn = useCallback(
    (join: NetworkJoin) => seenStore.set((keys) => (keys.includes(joinKey(join)) ? keys : [joinKey(join), ...keys].slice(0, REMEMBERED))),
    [],
  );
  return { joins, onJoinDrawn };
}
