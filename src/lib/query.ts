// TanStack Query setup: one QueryClient, persisted to AsyncStorage (localStorage on web),
// with online and focus detection wired for React Native.
//
// Persistence is what makes the offline queue possible (handoff "When something goes
// wrong": "Answers and messages queue and send on reconnect"). How the queue works is in
// src/lib/offline.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { defaultShouldDehydrateQuery, focusManager, MutationCache, onlineManager, QueryCache, QueryClient } from '@tanstack/react-query';
import type { PersistedClient, Persister, PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { AppState, Platform } from 'react-native';

import { mayRestore, ownerChanged } from './cacheOwner';
import { errorCode, isRetryable } from './errors';
import { queryKeys } from './queryKeys';
import { readStoredSessionUser } from './supabase';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

const DAY = 24 * 60 * 60 * 1000;

/** Bump when a cached shape changes, so old caches are dropped instead of misread. */
const CACHE_VERSION = '3';

// Online detection. Web uses the browser's online/offline events (TanStack default).
// Native asks NetInfo. A paused mutation resumes when this flips back to online.
if (Platform.OS !== 'web') {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    }),
  );
  // Refetch stale queries when the app comes back to the foreground.
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (s) => setFocused(s === 'active'));
    return () => sub.remove();
  });
}

// A signed-in call that comes back `unauthenticated` means the session is gone for good
// (the token could not be refreshed). Sign out so the gate shows Sign in, instead of every
// screen failing. Set by src/features/auth/session.tsx (lib cannot import a feature).
let onUnauthenticated: (() => void) | null = null;
export function setUnauthenticatedHandler(handler: (() => void) | null) {
  onUnauthenticated = handler;
}
function watchAuth(error: unknown) {
  if (errorCode(error) === 'unauthenticated') onUnauthenticated?.();
}

/** Retry only what could work a second time (network, server failure), at most `max` times. */
export function retryIfRetryable(max: number) {
  return (failureCount: number, error: unknown) => failureCount < max && isRetryable(error);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: watchAuth }),
  mutationCache: new MutationCache({ onError: watchAuth }),
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      // Must be at least the persister's maxAge, or restored data is collected at once.
      gcTime: DAY,
      retry: retryIfRetryable(2),
    },
    mutations: {
      // Actions that are not queued fail at once when offline and show their error
      // ("You're offline. Try again when you're back."). The queued ones (src/lib/offline.ts)
      // override this with networkMode 'online': offline they pause, are persisted, and
      // resume on reconnect.
      networkMode: 'always',
      retry: false,
    },
  },
});

const storagePersister = createAsyncStoragePersister({
  // No storage during web static rendering: the persister becomes a no-op.
  storage: isServer ? undefined : AsyncStorage,
  key: 'meshfolk-query-cache',
  throttleTime: 1000,
});

// ── Whose cache this is (src/lib/cacheOwner.ts) ─────────────────────────────────────────────
// Query keys are not per person, the cache is restored before the session is known, and
// queued actions resume on restore. So the cache is saved with its owner's id and restored
// only for the person whose session is stored now; anything else is deleted unread, so no
// earlier person's data shows and none of their queued answers or messages is sent.

/** The signed-in person the in-memory cache belongs to; null before restore or after sign out. */
let cacheOwner: string | null = null;

type OwnedClient = PersistedClient & { owner?: string };

export const queryPersister: Persister = {
  persistClient: (client) => {
    // Nobody signed in: nothing is written.
    if (!cacheOwner) return undefined;
    return storagePersister.persistClient({ ...client, owner: cacheOwner } as OwnedClient);
  },
  restoreClient: async () => {
    const [saved, sessionUser] = await Promise.all([
      storagePersister.restoreClient() as Promise<OwnedClient | undefined>,
      readStoredSessionUser(),
    ]);
    if (!cacheOwner) cacheOwner = sessionUser;
    if (!saved) return undefined;
    if (!mayRestore(saved.owner, sessionUser)) {
      await storagePersister.removeClient();
      return undefined;
    }
    return saved;
  },
  removeClient: () => storagePersister.removeClient(),
};

/**
 * The session knows who is signed in (src/features/auth/session.tsx calls this on every
 * session change). If that is a different person from the cache's owner, the cache and the
 * queue are dropped at once, before anything renders their data or sends their actions.
 */
export function claimCache(userId: string | null) {
  if (ownerChanged(cacheOwner, userId)) {
    queryClient.getMutationCache().clear();
    queryClient.clear();
    void storagePersister.removeClient();
  }
  if (userId) cacheOwner = userId;
}

/**
 * App start or reload, once the cache is restored (PersistQueryClientProvider onSuccess): the
 * network list, Inbox, Chats and my ask status are fetched again whatever their age, because a
 * block or a closed request reaches nobody as an event (and an ask sent just before a reload
 * must read "Asked" at once: fixes F24). My profile too: a tour finished on another device
 * (tour_done_at) reaches nobody as an event either, and the tour waits for this fetch before it
 * starts by itself (src/features/tour/model.ts, shouldAutoStart). The restored data shows until
 * the answer comes.
 */
export function refreshAfterRestore() {
  // A cache is restored only for its owner, so the owner's key is the restored profile.
  const myProfile = queryKeys.myProfile(cacheOwner ?? undefined);
  for (const queryKey of [queryKeys.network, queryKeys.inbox, queryKeys.chats, queryKeys.askStatus, myProfile]) {
    void queryClient.invalidateQueries({ queryKey, exact: true });
  }
}

export const persistOptions: PersistQueryClientProviderProps['persistOptions'] = {
  persister: queryPersister,
  maxAge: DAY,
  buster: CACHE_VERSION,
  dehydrateOptions: {
    // Persist the offline queue: paused queued actions, and chat messages that failed (so
    // "Not sent. Tap to try again." survives a restart). Successful queries persist too, except my live code.
    shouldDehydrateMutation: (mutation) =>
      isQueuedKey(mutation.options.mutationKey) &&
      (mutation.state.isPaused || (mutation.state.status === 'error' && isMessageKey(mutation.options.mutationKey))),
    // My live code stays in memory only (F21): a code kept on disk could show after it died.
    shouldDehydrateQuery: (query) =>
      defaultShouldDehydrateQuery(query) && query.queryKey[0] !== queryKeys.qrToken[0],
  },
};

function isQueuedKey(key: readonly unknown[] | undefined): boolean {
  return key?.[0] === 'offline';
}
function isMessageKey(key: readonly unknown[] | undefined): boolean {
  return key?.[0] === 'offline' && key[1] === 'send_message';
}

/** Sign out: forget every cached name, message and queued action on this device. */
export async function clearQueryCache() {
  cacheOwner = null;
  queryClient.cancelQueries();
  queryClient.getMutationCache().clear();
  queryClient.clear();
  await queryPersister.removeClient();
}
