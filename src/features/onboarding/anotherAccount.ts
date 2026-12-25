// "Use another account" on the name step: out of this account and back to the ways in.
import { adultStore } from '@/features/auth/adult';
import { carryThroughSignOut } from '@/features/auth/forget';
import { returnToStore } from '@/features/auth/returnTo';
import { signOut } from '@/features/auth/signIn';
import { pendingConnectStore } from '@/features/meet/pendingConnect';
import { routes } from '@/lib/routes';

import { onboardingDraft } from './about';

/**
 * Signing out takes everything off this phone. Three things are the person's and not the
 * account's, and go with them to the next one: the code they scanned (it is used up, so without its
 * claim the two would have to start again), the name and monster of this step, and the tick. With a
 * code waiting they land on its page, which has the ways in too (SignInScreen).
 */
export async function leaveForAnotherAccount(): Promise<void> {
  const kept = pendingConnectStore.get();
  const draft = onboardingDraft.get();
  const adult = adultStore.get();
  const over = carryThroughSignOut(() => {
    onboardingDraft.set(draft);
    if (adult) adultStore.set(true);
    if (!kept) return;
    pendingConnectStore.set(kept);
    if (kept.claim && !kept.askedAt) returnToStore.set(routes.connect(kept.token));
  });
  try {
    await signOut();
  } finally {
    over();
  }
}
