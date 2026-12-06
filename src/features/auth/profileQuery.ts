// My own profile row, the one query the session gate needs. Kept apart from hooks.ts so the
// session provider does not import the screen hooks (which import the session).
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

/**
 * My profiles row. `data` is null while onboarding is not finished (no row yet).
 * Disabled until there is a signed-in user. Cached on the device, so a signed-in person
 * who opens the app offline still reaches their tabs.
 */
export function useMyProfile(userId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.myProfile(userId),
    queryFn: () => api.getMyProfile(),
    enabled: userId !== undefined,
  });
}
