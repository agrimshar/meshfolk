// TanStack Query setup: one QueryClient, with online and focus detection wired for React
// Native, and what it keeps on the device (AsyncStorage; localStorage on web) in two places:
//
// - 'meshfolk-query-cache': copies of what the server sent, for 30 days (savedCache.ts), dropped
//   when CACHE_VERSION changes, and safe to drop at any time.
// - 'meshfolk-offline-queue': what the person wrote and the server does not have yet
//   (src/lib/queueStore.ts). Never dropped with the cache. How the queue works: src/lib/offline.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { defaultShouldDehydrateQuery, focusManager, hashKey, MutationCache, onlineManager, QueryCache, QueryClient } from '@tanstack/react-query';
import type { PersistedClient, Persister, PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { AppState, Platform } from 'react-native';

import { mayRestore, ownerChanged } from './cacheOwner';
import type { MyProfile } from './api.types';
import { isKept, parseCached } from './contract/cached';
import { env } from './env';
import { errorCode, isRetryable, isUnexpected } from './errors';
import { queryKeys } from './queryKeys';
import { createQueueStore } from './queueStore';
import { isUp, reachConfig } from './reach';
import { forgetReports, report, type FailureWhere } from './report';
import { KEEP_DAYS, savedText, WATCHED_KEYS, worthKeeping } from './savedCache';
import { itemsFromOldCache } from './savedQueue';
import { createSlot } from './slot';
import { lineWatch, sessionKeeper } from './supabase';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

const DAY = 24 * 60 * 60 * 1000;

/** Bump when a cached shape changes, so old caches are dropped instead of misread. */
const CACHE_VERSION = '3';

// Online: there is a network, it carries something (lineWatch.ts), and there is a session that calls can
// use (sessionKeeper.ts). Web hears the browser's events, native asks NetInfo (reach.ts). A paused query
// or mutation goes on when this flips back.
onlineManager.setEventListener((setOnline) => {
  let network = true;
  let line = true;
  let usable = true;
  const tell = () => setOnline(network && line && usable);
  const onNetwork = (up: boolean) => {
    network = up;
    if (up) {
      lineWatch.wake();
      sessionKeeper.wake();
    }
    tell();
  };
  const stopLine = lineWatch.watch((good) => {
    line = good;
    if (good) sessionKeeper.wake();
    tell();
  });
  const stopKeeper = sessionKeeper.watch((ok) => {
    usable = ok;
    tell();
  });
  const stopNetwork = watchNetwork(onNetwork);
  return () => {
    stopLine();
    stopKeeper();
    stopNetwork();
  };
});

function watchNetwork(onNetwork: (up: boolean) => void): () => void {
  if (Platform.OS !== 'web') {
    NetInfo.configure(reachConfig(env.supabaseUrl));
    return NetInfo.addEventListener((state) => onNetwork(isUp(state)));
  }
  if (isServer) return () => undefined;
  const up = () => onNetwork(true);
  const down = () => onNetwork(false);
  window.addEventListener('online', up);
  window.addEventListener('offline', down);
  return () => {
    window.removeEventListener('online', up);
    window.removeEventListener('offline', down);
  };
}

if (Platform.OS !== 'web') {
  // Refetch stale queries when the app comes back to the foreground.
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (s) => setFocused(s === 'active'));
    return () => sub.remove();
  });
}

/** My profile, read again, shows the gate a suspension at once. Not after its own failure: that is the answer. */
function askTheGate() {
  const queryKey = queryKeys.myProfile(cacheOwner ?? undefined);
  if (queryClient.getQueryState(queryKey)?.status !== 'error') void queryClient.invalidateQueries({ queryKey });
}

/** Every failed query and mutation, once its retries are used up. */
const watch = (where: FailureWhere) => (error: unknown) => {
  const code = errorCode(error);
  // A function of ours says that the session is over (signed out elsewhere, deleted). The auth
  // server decides, and then the gate shows Sign in.
  if (code === 'unauthenticated') void sessionKeeper.check();
  if (code === 'account_suspended') askTheGate();
  if (isUnexpected(error)) report(error, where);
};

/** Retry only what could work a second time (network, server failure), at most `max` times. */
export function retryIfRetryable(max: number) {
  return (failureCount: number, error: unknown) => failureCount < max && isRetryable(error);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: watch('query') }),
  mutationCache: new MutationCache({ onError: watch('mutation') }),
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      // What leaves the memory leaves the device with the next save. Not KEEP_DAYS: a timer
      // cannot wait that long, and one that is asked to rings at once.
      gcTime: 24 * DAY,
      retry: retryIfRetryable(2),
    },
    mutations: {
      // Actions that are not queued fail at once when offline and show their error
      // ("You're offline. Try again when you're back."). The queued ones (src/lib/offline.ts)
      // override this with networkMode 'online': offline they pause, are kept on the
      // device, and resume on reconnect.
      networkMode: 'always',
      retry: false,
    },
  },
});

// The lists that live updates watch (src/lib/realtime/versions.ts) never grow old by the clock: a
// check every minute, at every start and on every return to the app says which of them changed. My
// profile only once it exists: until then nothing asks.
for (const queryKey of WATCHED_KEYS) {
  queryClient.setQueryDefaults(queryKey, { staleTime: (query) => (query.state.data ? Infinity : 30 * 1000) });
}

const storage = isServer ? null : AsyncStorage;

// ── Whose data this is (src/lib/cacheOwner.ts) ──────────────────────────────────────────────
// Query keys are not per person, the cache is restored before the session is known, and
// queued actions resume on restore. So both places are saved with their owner's id and read
// only for the person whose session is stored now; anything else is deleted unread, so no
// earlier person's data shows and none of their queued answers or messages is sent.

/** The signed-in person the in-memory cache belongs to; null before restore or after sign out. */
let cacheOwner: string | null = null;

type OwnedClient = PersistedClient & { owner?: string };

const cacheSlot = createSlot(storage, 'meshfolk-query-cache');
/** The cache is saved at most this often. */
const SAVE_EVERY_MS = 1000;
let unsaved: OwnedClient | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function saveCache() {
  saveTimer = null;
  const client = unsaved;
  unsaved = null;
  // The owner is checked again when it is written: a sign out may have come in between.
  void cacheSlot
    .write(() => (client?.owner && client.owner === cacheOwner ? savedText(client) : undefined))
    .catch((error: unknown) => report(error, 'storage'));
}

async function removeSavedCache() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  unsaved = null;
  await cacheSlot.remove();
}

const queue = createQueueStore({ client: queryClient, storage, owner: () => cacheOwner, makeRoom: removeSavedCache });
/** The stored session could not be read, so whose data is saved is not known yet (claimCache). */
let restoreLater = false;

// Before the client itself hears of it (its provider mounts later) and sends what waits.
for (const manager of [onlineManager, focusManager]) {
  manager.subscribe((ready: boolean) => {
    if (ready) queue.holdBackOld();
  });
}
// Their timers rest with the app: back in front, both ask at once.
focusManager.subscribe((inFront) => {
  if (!inFront) return;
  lineWatch.wake();
  sessionKeeper.wake();
});

/** The saved cache, or undefined when there is none or it cannot be read. */
async function readSavedCache(): Promise<OwnedClient | undefined> {
  try {
    const saved = JSON.parse((await cacheSlot.read()) ?? 'null') as OwnedClient | null;
    if (!saved) return undefined;
    if (Array.isArray(saved.clientState?.queries)) {
      // A row that is too old, or that this build cannot read any more, is left out and loads again.
      const now = Date.now();
      const queries = saved.clientState.queries.filter(
        (q) => Array.isArray(q?.queryKey) && Boolean(q.state) && worthKeeping(q, now) && parseCached(q.queryKey, q.state.data) !== undefined,
      );
      return { ...saved, clientState: { ...saved.clientState, queries } };
    }
  } catch (error) {
    report(error, 'storage');
  }
  await removeSavedCache();
  return undefined;
}

export const queryPersister: Persister = {
  persistClient: (client) => {
    // Nobody signed in: nothing is written.
    if (!cacheOwner || restoreLater) return;
    unsaved = { ...client, owner: cacheOwner };
    saveTimer ??= setTimeout(saveCache, SAVE_EVERY_MS);
  },
  restoreClient: async () => {
    try {
      const person = await sessionKeeper.person().catch(() => sessionKeeper.person());
      if (!cacheOwner) cacheOwner = person;
      return await restoreFor(person);
    } catch (error) {
      // Nothing is read, written or removed until the session says who is signed in.
      restoreLater = true;
      report(error, 'storage');
      return undefined;
    }
  },
  removeClient: removeSavedCache,
};

/** The saved cache of this person, with the queue already back in memory. */
async function restoreFor(person: string | null): Promise<OwnedClient | undefined> {
  const saved = await readSavedCache();
  const mine = saved && mayRestore(saved.owner, person) ? saved : undefined;
  // Builds up to 1.1.0 kept the queue in the cache: move it out before the cache's own
  // rules (age, version) can drop it.
  const old = itemsFromOldCache(mine?.clientState.mutations);
  await queue.restore(person, old);
  // Signed out meanwhile.
  if (cacheOwner !== person) return undefined;
  if (!mine) {
    if (saved) await removeSavedCache();
    return undefined;
  }
  const cache = { ...mine, clientState: { ...mine.clientState, mutations: [] } };
  if (old.length > 0) await cacheSlot.write(() => (cache.owner === cacheOwner ? savedText(cache) : undefined));
  return cacheOwner === person ? cache : undefined;
}

/**
 * Who is signed in now, said on every session change (src/features/auth/forget.ts, which clears
 * the rest of the device too). If that is a different person from the cache's owner, the cache and
 * the queue are dropped at once, before anything renders their data or sends their actions.
 */
export function claimCache(userId: string | null) {
  if (ownerChanged(cacheOwner, userId)) void clearQueryCache();
  if (userId) cacheOwner = userId;
  if (userId && restoreLater) {
    restoreLater = false;
    void restoreFor(userId)
      .then(() => queryClient.resumePausedMutations())
      .catch((error: unknown) => report(error, 'storage'));
  }
}

/** Did the person signed in now queue this action? `variables`: the object that it was queued with. */
export function isMine(variables: unknown): boolean {
  return cacheOwner !== null && queue.ownerOf(variables) === cacheOwner;
}

/**
 * As isMine, for the moment right before the call: the stored session, whose token the call will
 * carry, is asked too. Rejects when the phone cannot open it now.
 */
export async function mayStillSend(variables: unknown): Promise<boolean> {
  return (await sessionKeeper.person()) === queue.ownerOf(variables) && isMine(variables);
}

/** Sign out: forget every cached name, message and queued action and the crash log, in memory and on this device. */
export async function clearQueryCache() {
  // First: from here on a save that was already under way writes nothing.
  cacheOwner = null;
  void queryClient.cancelQueries();
  forgetReports();
  const queueGone = queue.forget();
  queryClient.clear();
  await Promise.all([queueGone, removeSavedCache()]).catch((error: unknown) => report(error, 'storage'));
}

/**
 * "Try again" on an error screen: a cached row this build cannot draw must not come back. The
 * cached copies go, in memory and on the device; the queue stays. `keepMe` (a screen inside
 * the app failed, the app around it did not): my own profile row stays until its fresh copy
 * arrives, so the session gate does not close and take the open screens with it.
 */
export async function dropCachedData({ keepMe }: { keepMe: boolean }) {
  const me = hashKey(queryKeys.myProfile(cacheOwner ?? undefined));
  const removed = removeSavedCache();
  void queryClient.resetQueries({ predicate: (query) => !keepMe || query.queryHash !== me });
  if (keepMe) void queryClient.invalidateQueries({ queryKey: queryKeys.myProfile(cacheOwner ?? undefined) });
  await removed.catch((error: unknown) => report(error, 'storage'));
}

/** App start, once the saved data is back or could not be read: send what waits, then refresh what nothing else will. */
export function resumeAfterRestore() {
  void queryClient.resumePausedMutations();
  refreshAfterRestore();
}

/**
 * My ask status is fetched again whatever its age: an ask sent just before a reload must read
 * "Asked" at once (fixes F24). My profile too while it says that the tour is not done: another
 * device may have finished it, and the tour waits for this fetch before it starts by itself
 * (src/features/tour/model.ts, shouldAutoStart). The network list, Inbox, Chats and otherwise my
 * profile are fetched again only if they changed: src/lib/realtime/versions.ts asks once.
 */
function refreshAfterRestore() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.askStatus, exact: true });
  // A cache is restored only for its owner, so the owner's key is the restored profile.
  const myProfile = queryKeys.myProfile(cacheOwner ?? undefined);
  if (!queryClient.getQueryData<MyProfile | null>(myProfile)?.tour_done_at) {
    void queryClient.invalidateQueries({ queryKey: myProfile, exact: true });
  }
}

export const persistOptions: PersistQueryClientProviderProps['persistOptions'] = {
  persister: queryPersister,
  maxAge: KEEP_DAYS * DAY,
  buster: CACHE_VERSION,
  dehydrateOptions: {
    // The offline queue has its own place (src/lib/queueStore.ts).
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: (query) => defaultShouldDehydrateQuery(query) && isKept(query.queryKey),
  },
};
