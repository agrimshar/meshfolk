// The threads between people I introduced to each other, for the map. Each draws itself once on this
// phone, without words: the moment has just told me (features/inbox/moment). Which ones have been seen
// is kept here and cleared at sign-out. Pressing one says whose introduction it is.
import { useIsFocused } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { useToast, type NetworkJoin } from '@/components';
import { useAnyPopupOpen } from '@/components/openPopups';
import { useIntroductionsQuery } from '@/features/introduce/queries';
import { createStore, useStore } from '@/lib/store';

import { introducedLine } from './mapModel';
import { joinKey, threads, type BloomPerson } from './model';

const seenStore = createStore<string[]>([], { persistKey: 'threads-seen' });
/** The server gives the 6 newest: more than that need not be remembered. */
const REMEMBERED = 24;

export type Threads = {
  joins: NetworkJoin[];
  onJoinDrawn: (join: NetworkJoin) => void;
  onPressJoin: (join: NetworkJoin) => void;
};

/** `covered`: something lies over the map, or somebody is taking a place. A new thread waits until I can see it being drawn; two new ones come one after the other. */
export function useThreads(people: readonly BloomPerson[], covered: boolean): Threads {
  const made = useIntroductionsQuery().data?.threads;
  const seen = useStore(seenStore);
  const toast = useToast();
  const popup = useAnyPopupOpen();
  const inFront = useIsFocused();
  const waits = covered || popup || !inFront;
  const joins = useMemo(() => {
    const name = new Map(people.map((p) => [p.id, p.firstName]));
    const known = threads(made ?? [], seen).flatMap((join) => {
      const [a, b] = [name.get(join.a), name.get(join.b)];
      return a && b ? [{ ...join, label: introducedLine(a, b) }] : [];
    });
    const next = known.find((join) => join.fresh);
    return known.filter((join) => !join.fresh || (join === next && !waits));
  }, [made, seen, people, waits]);
  const say = useCallback((join: NetworkJoin) => toast.show(join.label), [toast]);
  const onJoinDrawn = useCallback(
    (join: NetworkJoin) => seenStore.set((keys) => (keys.includes(joinKey(join)) ? keys : [joinKey(join), ...keys].slice(0, REMEMBERED))),
    [],
  );
  return { joins, onJoinDrawn, onPressJoin: say };
}
