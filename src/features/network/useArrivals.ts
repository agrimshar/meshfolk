// Who takes a place on the map in front of me: somebody I met since I last saw it. Each comes once
// on this phone; who has been seen is kept here and cleared at sign-out.
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useToast } from '@/components';
import { useAnyPopupOpen } from '@/components/openPopups';
import { useActiveFocus } from '@/features/meet/useActiveFocus';
import { createStore, useStore } from '@/lib/store';
import { durations } from '@/theme/motion';

import { haveCome, metLine, newcomers } from './mapModel';
import { useNetworkQuery } from './queries';

const seenStore = createStore<string[]>([], { persistKey: 'places-taken' });

let coming = false;
let quietFrom = 0;
/** Somebody is about to take their place, is doing so, or the words about it still show: the tour's card waits. */
export const isSomeoneArriving = () => coming || Date.now() < quietFrom;

export type Arrivals = {
  /** Who has been seen before is known: until then nobody is drawn. */
  read: boolean;
  /** Those who are not on the map yet: they wait until I can see them come. */
  waiting: ReadonlySet<string>;
  /** Everybody I know is among them: the map still shows the place for my first person. */
  first: boolean;
  /** Those who come now, in the order they land. */
  arriving: readonly string[];
  /** `ids`: those who have a place among the closest. The others are in the list of all people. */
  onArrived: (ids: readonly string[]) => void;
};

/** `covered`: something lies over the map. */
export function useArrivals(covered: boolean): Arrivals {
  const { data: contacts, dataUpdatedAt } = useNetworkQuery();
  const toast = useToast();
  const seen = useStore(seenStore);
  const [read, setRead] = useState(false);
  useEffect(() => {
    let live = true;
    void seenStore.ready.then(() => live && setRead(true));
    return () => {
      live = false;
    };
  }, []);
  const popup = useAnyPopupOpen();
  const { active: inFront, since } = useActiveFocus();
  // A list that has not changed is not read again, so its own time may be days old.
  const now = Math.max(since, dataUpdatedAt);
  const fresh = useMemo(() => newcomers(contacts ?? [], seen, now), [contacts, seen, now]);

  // Once they come they come: what covers the map meanwhile does not take them away again.
  const [arriving, setArriving] = useState<readonly string[]>([]);
  if (read && !covered && !popup && inFront && arriving.length === 0 && fresh.length > 0) setArriving(fresh.map((c) => c.id));

  const due = fresh.length > 0;
  useEffect(() => {
    coming = due && inFront;
    return () => {
      coming = false;
    };
  }, [due, inFront]);

  const waiting = useMemo(() => new Set(fresh.map((c) => c.id).filter((id) => !arriving.includes(id))), [fresh, arriving]);
  const onArrived = useCallback((ids: readonly string[]) => {
    const came = fresh.filter((c) => ids.includes(c.id));
    if (came.length > 0) {
      quietFrom = Date.now() + durations.toast + durations.standard;
      toast.show(metLine(came, new Date()));
    }
    seenStore.set((ids) => haveCome(contacts ?? [], [...arriving, ...ids], now));
    setArriving([]);
  }, [arriving, contacts, fresh, now, toast]);
  const first = waiting.size > 0 && (contacts ?? []).every((c) => waiting.has(c.id));
  return { read, waiting, first, arriving, onArrived };
}
