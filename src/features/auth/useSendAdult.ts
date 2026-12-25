import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';
import { useStore } from '@/lib/store';

import { adultStore } from './adult';
import { useMyProfile } from './profileQuery';

/**
 * An account from before the question was asked: the tick on Sign in is sent once. A new account
 * sends it with the first name (src/features/onboarding/useNameStep.ts). A call that fails is
 * made again at the next start: the tick stays on this device.
 */
export function useSendAdult(userId: string | undefined, ready: boolean): void {
  const client = useQueryClient();
  const ticked = useStore(adultStore);
  const { data: profile } = useMyProfile(userId);
  const send = ready && ticked && Boolean(profile) && profile?.adult_confirmed_at === null;
  useEffect(() => {
    if (!send) return;
    api
      .updateProfile({ adult: true })
      .then((next) => client.setQueryData(queryKeys.myProfile(userId), next))
      .catch(() => undefined);
  }, [client, send, userId]);
}
