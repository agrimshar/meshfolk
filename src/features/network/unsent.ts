// The ask I was writing, by person, so closing the popup by mistake loses nothing. In memory only: it
// is gone when it is sent, after a restart, and at sign-out (src/lib/store.ts).
import { createStore, useStore } from '@/lib/store';

import { originOf, unsentFor, type AskTarget, type Unsent } from './askModel';

const unsent = createStore<Readonly<Record<string, Unsent>>>({});

export function useUnsent(target: AskTarget | null): string | null {
  const all = useStore(unsent);
  return target ? unsentFor(all, target) : null;
}

export function keepUnsent(target: AskTarget, text: string) {
  unsent.set((all) => ({ ...all, [target.mutual.id]: { from: originOf(target), text } }));
}

/** It is sent, or (`blank`) nothing is left of it: the next time starts afresh. */
export function dropUnsent(personId: string, { blank = false } = {}) {
  if (blank && unsent.get()[personId]?.text.trim() !== '') return;
  unsent.set((all) => {
    const { [personId]: _, ...rest } = all;
    return rest;
  });
}
