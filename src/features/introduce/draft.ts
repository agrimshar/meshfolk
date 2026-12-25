// The two lines while they are written, on this phone only: kept over the steps, over a call that
// fails and over a restart. One pair at a time; gone once both are asked, and at sign out.
import { createStore } from '@/lib/store';

import { pairKey } from './pairModel';

/** What only the server sees in a line. It counts until one of the lines changes. */
export type Refused = 'names_the_other' | 'text_not_allowed';

type Draft = { pair: string; lines: Record<string, string>; refused?: Refused };

export const draftStore = createStore<Draft | null>(null, { persistKey: 'introduce-draft' });

export function writeLine(a: string, b: string, to: string, text: string) {
  const pair = pairKey(a, b);
  draftStore.set((d) => ({ pair, lines: { ...(d?.pair === pair ? d.lines : null), [to]: text } }));
}

/**
 * "Ask them both" came back because of the words: the lines say so where they are written. Not when
 * a line changed while the call was on its way: `asked` is what the server saw.
 */
export function refuseLines(a: string, b: string, asked: readonly { id: string; text: string }[], refused: Refused) {
  draftStore.set((d) => (d && asked.every((line) => lineIn(d, a, b, line.id) === line.text) ? { ...d, refused } : d));
}

export const refusedIn = (draft: Draft | null, a: string, b: string): Refused | null =>
  (draft?.pair === pairKey(a, b) ? draft.refused : undefined) ?? null;

/** What I wrote to `to` about these two, or ''. */
export const lineIn = (draft: Draft | null, a: string, b: string, to: string): string =>
  (draft?.pair === pairKey(a, b) ? draft.lines[to] : undefined) ?? '';
