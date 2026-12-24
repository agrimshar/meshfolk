// Server data shared by several features: my network. One query, so the bloom, All people,
// search, Meet's first-run line and the chat header share a cache.
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';
import { checkForChanges } from '@/lib/realtime';

/** get_network(): my met contacts (closest first) then my introduced contacts. */
export function useNetworkQuery() {
  const { status } = useSession();
  return useQuery({
    queryKey: queryKeys.network,
    queryFn: () => api.getNetwork(),
    enabled: status === 'ready',
  });
}

/**
 * The network list for a screen that shows it (Network, All people). Each time the screen gains
 * focus the app asks what changed, and fetches the list only then: a block reaches the blocked
 * person as no event, so nothing else drops the blocker at once.
 */
export function useNetworkOnFocus() {
  const query = useNetworkQuery();
  useFocusEffect(useCallback(() => checkForChanges(), []));
  return query;
}

/** get_kept_asks(): the asks I keep, newest first. */
export function useKeptAsksQuery(enabled = true) {
  const { status } = useSession();
  return useQuery({ queryKey: queryKeys.keptAsks, queryFn: () => api.getKeptAsks(), enabled: enabled && status === 'ready' });
}
