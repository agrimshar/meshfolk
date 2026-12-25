// Which of my lists changed on the server, so that a catch-up fetches those and no others.
//
// getVersions() answers a digest of each list as it is now. Each list in the query cache carries
// the digest it was fetched under: the last one that was answered before that fetch began. So a
// list is at least as new as its digest, and the same digest again means nothing to fetch. Where
// this cannot be told, the list counts as changed: one read too many, never an old list kept.
// The digests are saved with the lists (queryKeys.versions), so a restart fetches only what
// changed while the app was closed.
import type { QueryClient } from '@tanstack/react-query';

import type { ListVersions, Versions } from '../api.types';
import { queryKeys } from '../queryKeys';

const NAMES = ['network', 'chats', 'inbox', 'profile'] as const;
export type WatchedList = (typeof NAMES)[number];

/** My profile loads just before live updates start. An older copy is from before a restart. */
const BEFORE_START_MS = 1000;

interface Fetch {
  version: string | undefined;
  /** What the list was, and what it was known to be, when the fetch began. */
  data: unknown;
  before: string | undefined;
}

export interface VersionedLists {
  /** Before anything is fetched because of this answer. */
  answered: (versions: Versions) => void;
  /**
   * Fetches the lists that differ from the last answer, those on screen now. Says which they are.
   * `starting`: a list that has only just loaded, before the first answer, waits for the next
   * check, so no start fetches it twice.
   */
  refresh: (options?: { starting: boolean }) => ReadonlySet<WatchedList>;
  /** Nobody can say what changed: fetches every list again. */
  refreshAll: () => ReadonlySet<WatchedList>;
  stop: () => void;
}

export function createVersionedLists(client: QueryClient, userId: string): VersionedLists {
  const keys: Record<WatchedList, readonly unknown[]> = {
    network: queryKeys.network,
    chats: queryKeys.chats,
    inbox: queryKeys.inbox,
    profile: queryKeys.myProfile(userId),
  };
  const cache = client.getQueryCache();
  const start = Date.now() - BEFORE_START_MS;
  const fetches = new Map<WatchedList, Fetch>();
  let latest: Versions | null = null;

  const find = (name: WatchedList) => cache.find({ queryKey: keys[name], exact: true });

  /** The digest of the copy in the cache. A copy that something else wrote since has none. */
  function known(name: WatchedList): string | undefined {
    const mark = client.getQueryData<ListVersions>(queryKeys.versions)?.[name];
    return mark && mark.at === find(name)?.state.dataUpdatedAt ? mark.version : undefined;
  }

  function mark(name: WatchedList, version: string | undefined, at: number) {
    client.setQueryData<ListVersions>(queryKeys.versions, (marks) => ({
      ...(marks ?? { network: null, chats: null, inbox: null, profile: null }),
      [name]: version === undefined ? null : { version, at },
    }));
  }

  function begin(name: WatchedList) {
    fetches.set(name, { version: latest?.[name], data: find(name)?.state.data, before: known(name) });
  }

  const stop = cache.subscribe((event) => {
    if (event.type !== 'updated') return;
    const name = NAMES.find((n) => find(n) === event.query);
    if (!name) return;
    if (event.action.type === 'fetch') begin(name);
    if (event.action.type !== 'success') return;
    const { data, dataUpdatedAt } = event.query.state;
    const from = event.action.manual ? undefined : fetches.get(name);
    // Other content under the same digest: the list moved on, and could move back unseen.
    const moved = from?.version === from?.before && data !== from?.data;
    mark(name, moved ? undefined : from?.version, dataUpdatedAt);
  });

  function fetchAgain(name: WatchedList) {
    // One that is running is started over, without a 'fetch' event.
    if (find(name)?.isActive()) begin(name);
    void client.invalidateQueries({ queryKey: keys[name], exact: true });
  }

  return {
    answered: (versions) => {
      latest = versions;
    },

    refresh({ starting } = { starting: false }) {
      const changed = new Set<WatchedList>();
      for (const name of NAMES) {
        const query = find(name);
        if (!query || !latest) continue;
        const { data, dataUpdatedAt, fetchStatus } = query.state;
        const version = known(name);
        if (data !== undefined && version === latest[name]) continue;
        changed.add(name);
        const running = fetchStatus === 'fetching';
        const firstLoad = data === undefined && running;
        const newEnough = running && fetches.get(name)?.version === latest[name];
        const justLoaded = starting && version === undefined && dataUpdatedAt > start;
        if (!firstLoad && !newEnough && !justLoaded) fetchAgain(name);
      }
      return changed;
    },

    refreshAll() {
      latest = null;
      for (const name of NAMES) if (find(name)) fetchAgain(name);
      return new Set(NAMES);
    },

    stop,
  };
}
