// Server data shared by several features: my network. One query, so the bloom, All people,
// search, Meet's first-run line and the chat header share a cache.
import { useQuery } from '@tanstack/react-query';

import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

/** get_network(): my met contacts (closest first) then my introduced contacts. */
export function useNetworkQuery() {
  const { status } = useSession();
  return useQuery({
    queryKey: queryKeys.network,
    queryFn: () => api.getNetwork(),
    enabled: status === 'ready',
  });
}
