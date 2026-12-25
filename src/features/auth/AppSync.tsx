// Work that runs while someone is signed in and onboarded, rendered once by SessionProvider:
// - Live updates: my new notifications and messages, with catch-up (src/lib/realtime/).
// - A code opened as a link before sign in goes on to its page, where "Connect" waits (src/features/meet/pendingConnect.ts).
// - The first name Apple gave is forgotten once the profile exists.
// - "I'm 18 or older", ticked on the way in, reaches an account that has no such answer yet.
import { useEffect } from 'react';

import { queryClient } from '@/lib/query';
import { startRealtime } from '@/lib/realtime';
import { consumePendingConnect } from '@/features/meet/pendingConnect';

import { applePrefillStore } from './prefill';
import { useSendAdult } from './useSendAdult';

export function AppSync({ userId, ready }: { userId: string | undefined; ready: boolean }) {
  useSendAdult(userId, ready);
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
