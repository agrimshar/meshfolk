// Which copies of the server's answers stay on the device, so that the people someone met can be
// read without a network. Pure rules; src/lib/query.ts applies them. The Privacy Policy ("On your
// phone", src/features/legal/copy.ts) says the same.
//
// - Nothing is read any more once the app was not opened for 30 days (`maxAge`), and no copy
//   that was not loaded again for 30 days.
// - The lists that a check keeps current (WATCHED_KEYS) are right however long ago they were loaded.
// - All together at most MAX_LENGTH: Android reads no single value over 2 MB. The oldest go first.
import type { DehydratedState } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/react-query-persist-client';

import { queryKeys } from './queryKeys';

export const KEEP_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const MAX_LENGTH = 1_000_000;

type Row = Pick<DehydratedState['queries'][number], 'queryKey' | 'state'>;

/** The lists that live updates watch (src/lib/realtime/versions.ts): a small question says which of them changed. */
export const WATCHED_KEYS: readonly (readonly unknown[])[] = [queryKeys.network, queryKeys.inbox, queryKeys.chats, ['profile', 'me']];

const isWatched = ({ queryKey }: Row) =>
  queryKey[0] === queryKeys.versions[0] || WATCHED_KEYS.some((key) => key.every((part, i) => part === queryKey[i]));

export function worthKeeping(row: Row, now: number): boolean {
  return isWatched(row) || now - row.state.dataUpdatedAt < KEEP_DAYS * DAY;
}

/** The text to save. */
export function savedText(client: PersistedClient, maxLength: number = MAX_LENGTH): string {
  const text = JSON.stringify(client);
  if (text.length <= maxLength) return text;
  const { queries } = client.clientState;
  const worth = (row: Row) => (isWatched(row) ? Infinity : row.state.dataUpdatedAt);
  const lengths = new Map(queries.map((row) => [row, JSON.stringify(row).length + 1]));
  let room = maxLength - (text.length - [...lengths.values()].reduce((sum, length) => sum + length, 0));
  const fits = [...queries].sort((a, b) => worth(b) - worth(a)).filter((row) => (room -= lengths.get(row) ?? 0) >= 0);
  return JSON.stringify({ ...client, clientState: { ...client.clientState, queries: fits } });
}
