// A /c/<token> link opened before the person could use it (signed out, or onboarding not
// finished). The token is kept on the device. When the gate is `ready` (src/features/auth/
// AppSync.tsx) it is never redeemed by itself (product rule 1: a link alone never connects):
// within the code's 60 seconds the person goes back to /c/<token> and gets the same
// "Connect with this person?" as any link; after that, Meet says "That code has expired".
import { api } from '@/lib/backend';
import { CODE_EXPIRED, describeError } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { createStore } from '@/lib/store';

import { linkProblemStore, showConnected } from './connected';
import { keptTokenStep } from './model';

type Pending = { token: string; savedAt: number };

export const pendingConnectStore = createStore<Pending | null>(null, { persistKey: 'pending-connect' });

export function savePendingConnect(token: string) {
  pendingConnectStore.set({ token, savedAt: Date.now() });
}

let inFlight: string | null = null;

/**
 * Redeem a code and land on Meet with the Connected popup, or with "That code has expired".
 * Only after the person pressed "Connect" on /c/<token> (useConnectLink).
 */
export async function redeemAndShow(token: string): Promise<'connected' | 'failed'> {
  if (inFlight === token) return 'failed';
  inFlight = token;
  try {
    const contact = await api.redeemQrToken(token);
    showConnected(contact);
    nav.replace(routes.meet);
    return 'connected';
  } catch (error) {
    linkProblemStore.set(describeError(error, 'scan'));
    nav.replace(routes.meet);
    return 'failed';
  } finally {
    inFlight = null;
  }
}

/**
 * Navigate once the root navigator is mounted. Right after sign in the gate shows nothing
 * while the profile loads, then mounts the navigator and sends the person to their start
 * screen; expo-router throws if asked to navigate before that. So wait a moment, and try
 * again for a few seconds if it is still not mounted.
 */
async function navigateWhenMounted(go: () => void): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise((r) => setTimeout(r, attempt === 0 ? 300 : 150));
    try {
      go();
      return;
    } catch {
      // Not mounted yet.
    }
  }
}

/** Called by the session when ready: send a kept token to the confirm, or say it expired. */
export async function consumePendingConnect(): Promise<void> {
  await pendingConnectStore.ready;
  const pending = pendingConnectStore.get();
  if (!pending) return;
  pendingConnectStore.reset();
  if (keptTokenStep(pending.savedAt, Date.now()) === 'expired') {
    linkProblemStore.set(CODE_EXPIRED);
    await navigateWhenMounted(() => nav.replace(routes.meet));
    return;
  }
  await navigateWhenMounted(() => nav.replace(routes.connect(pending.token)));
}
