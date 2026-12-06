// The offline queue, built on TanStack Query persisted mutations.
//
// How it works:
// 1. A mutation that must survive being offline (and an app restart) has a stable
//    mutation key and a DEFAULT mutationFn registered with registerOfflineMutation
//    (src/lib/offlineQueue.ts). Paused mutations are saved without their function; after a
//    restart TanStack finds the function again by key. So registration must run before the
//    cache is restored: registerOfflineMutations() is called once in
//    src/shell/AppProviders.tsx, above PersistQueryClientProvider.
// 2. A hook calls useMutation({ mutationKey: offlineKeys.x }) and mutate(variables) with
//    JSON-serialisable variables only (ids and strings, never functions or Dates). What the
//    person sees meanwhile is derived from the mutation cache (useMutationState), not written
//    into query data, so it is the same after a restart.
// 3. Offline, the mutation pauses (networkMode 'online'), is written to storage by the
//    persister, and the Offline banner shows (useIsOnline in src/lib/online.ts).
// 4. On reconnect TanStack resumes it. After a restart, PersistQueryClientProvider's
//    onSuccess calls queryClient.resumePausedMutations().
// 5. A message carries a client_id, so a send that reached the server but whose answer was
//    lost is stored once when it is sent again (api.sendMessage).
//
// Which actions queue (handoff): answers (Accept, Ignore, Vouch, Pass) and chat messages.
// Nothing else queues; other actions fail at once offline and show their error.
import type { QueryClient } from '@tanstack/react-query';

// Feature registrations (one import per feature that queues actions).
import '@/features/chat/offline';
import '@/features/inbox/offline';

import { applyOfflineMutations } from './offlineQueue';

export { offlineKeys, registerOfflineMutation, type OfflineKey } from './offlineQueue';

/** Attach every registered function to the client. Called once, before restore. */
export function registerOfflineMutations(client: QueryClient) {
  applyOfflineMutations(client);
}
