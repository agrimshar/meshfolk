// Work that runs while someone is signed in and onboarded, rendered once by SessionProvider:
// - Realtime: one subscription to my notifications and one to messages, with catch-up
//   (src/lib/realtime.ts).
// - A /c/<token> link kept from before sign in is redeemed (src/features/meet/pendingConnect.ts).
// - The first name Apple gave is forgotten once the profile exists.
import { useEffect } from 'react';

import { queryClient } from '@/lib/query';
import { startRealtime } from '@/lib/realtime';
import { consumePendingConnect } from '@/features/meet/pendingConnect';

import { applePrefillStore } from './prefill';

export function AppSync({ userId, ready }: { userId: string | undefined; ready: boolean }) {
  useEffect(() => {
    if (!ready || !userId) return undefined;
    return startRealtime(userId, queryClient);
  }, [ready, userId]);

  useEffect(() => {
    if (!ready || !userId) return;
    void consumePendingConnect();
    applePrefillStore.reset();
  }, [ready, userId]);

  return null;
}
