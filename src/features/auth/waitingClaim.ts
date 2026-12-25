// Is this person joining because they scanned someone's code? Sign in and onboarding ask here: the
// form that makes an account comes first, and only a first name stands before the connection. Also
// true when the code is over by now: they still stand in front of each other, and Meet is next.
import type { KeptCode } from '@/features/meet/linkModel';
import { arrivalStore, pendingConnectStore } from '@/features/meet/pendingConnect';
import { useStore } from '@/lib/store';

export function useClaimWaiting(): boolean {
  const kept: KeptCode | null = useStore(pendingConnectStore);
  const arrived = useStore(arrivalStore);
  return arrived || (kept !== null && kept.askedAt === null);
}
