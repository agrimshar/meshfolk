// Server data shared by several features: my network. One query, so the bloom, All people,
// search, Meet's first-run line and the chat header share a cache.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { useSession } from '@/features/auth/session';
import type { ContactProfile, NetworkContact } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';
import { checkForChanges } from '@/lib/realtime';

import type { Known } from './people';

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

/**
 * The same people while I search among them for `asked`, each with their own sentence where this
 * phone has read their page. No call: only what is here already, looked up again for every search.
 */
export function useKnown(contacts: readonly NetworkContact[], asked: string): readonly Known[] {
  const client = useQueryClient();
  return useMemo(() => withSentences(client, contacts, asked), [client, contacts, asked]);
}

/** Outside the hook: what it reads from the cache is no input that React Compiler could see change. */
function withSentences(client: QueryClient, contacts: readonly NetworkContact[], asked: string): readonly Known[] {
  if (!asked) return contacts;
  return contacts.map((c) => ({ ...c, sentence: client.getQueryData<ContactProfile>(queryKeys.profile(c.id))?.bio ?? null }));
}

/** get_kept_asks(): the asks I keep, newest first. */
export function useKeptAsksQuery(enabled = true) {
  const { status } = useSession();
  return useQuery({ queryKey: queryKeys.keptAsks, queryFn: () => api.getKeptAsks(), enabled: enabled && status === 'ready' });
}
