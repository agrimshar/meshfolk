// The Connected popup (17) on both phones, and the expired-code popup after a link.
//
// - The scanner learns who they connected with from redeemQrToken() (useScanner,
//   useConnectLink, the pending link after sign in) and calls showConnected().
// - The code's owner learns it from a `connected` notification (src/lib/realtime.ts emits
//   appEvents.connected); the listener below loads the contact and calls showConnected().
// - The server notifies both people, so the scanner also gets a notification for a popup it
//   already showed, and catch-up replays a recent notification after a reload. The last popup
//   shown (person, time, closed or not) is kept on the device, and connectedIsNew() (model.ts)
//   lets each connection open the popup once.
// Both phones give one success haptic (design README), timed to the highfive (below).
// The Meet screen shows whatever is in connectedStore and calls closeConnected() on Close or
// Say hello.
import { AccessibilityInfo } from 'react-native';

import type { ConnectedContact, MyProfile } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { appEvents, CONNECTED_REPLAY_MS } from '@/lib/events';
import type { ShownError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { queryClient } from '@/lib/query';
import { createStore } from '@/lib/store';
import { durations } from '@/theme';

import { connectedIsNew, connectedVM, type ConnectedVM, type LastConnected } from './model';

export const connectedStore = createStore<ConnectedVM | null>(null);

/** The last Connected popup shown on this device. Persisted so a reload does not replay it. */
const lastConnectedStore = createStore<LastConnected | null>(null, { persistKey: 'last-connected' });

/** A /c/<token> link that did not work: Meet shows "That code has expired". */
export const linkProblemStore = createStore<ShownError | null>(null);

function myTags(): string[] {
  const mine = queryClient
    .getQueriesData<MyProfile | null>({ queryKey: ['profile', 'me'] })
    .map(([, data]) => data)
    .find((d): d is MyProfile => Boolean(d));
  return mine?.tags ?? [];
}

function isNew(contactId: string, source: 'scan' | 'notification'): boolean {
  return connectedIsNew({
    contactId,
    source,
    showingId: connectedStore.get()?.contactId ?? null,
    last: lastConnectedStore.get(),
    now: Date.now(),
    windowMs: CONNECTED_REPLAY_MS,
  });
}

/**
 * The success haptic lands when the two highfive monsters meet (durations.connected after the
 * popup opens). With Reduce Motion the monsters do not move, so it comes at once.
 */
function successHaptic() {
  const later = () => setTimeout(() => haptics.success(), durations.connected);
  void AccessibilityInfo.isReduceMotionEnabled()
    .then((reduce) => (reduce ? haptics.success() : later()))
    .catch(later);
}

/**
 * Open the Connected popup with this person and tap once. source: 'scan' after my own redeem
 * (scan or link), 'notification' when the server tells me. Does nothing if this connection
 * already had its popup (see connectedIsNew).
 */
export function showConnected(
  contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar' | 'bio' | 'tags'>,
  source: 'scan' | 'notification' = 'scan',
) {
  if (!isNew(contact.id, source)) return;
  connectedStore.set(connectedVM(contact, myTags()));
  lastConnectedStore.set({ contactId: contact.id, at: Date.now(), closed: false });
  successHaptic();
}

/** Close the popup (Close, or Say hello on its way to the chat). It does not open again for this connection. */
export function closeConnected() {
  connectedStore.set(null);
  lastConnectedStore.set((last) => (last && !last.closed ? { ...last, closed: true } : last));
}

appEvents.connected.on(({ contactId, source }) => {
  if (source !== 'notification') return;
  // My code was scanned (or this is the notification for my own scan). Wait for the kept
  // record, skip a popup already shown, then load the new contact (a met profile carries
  // the sentence).
  void lastConnectedStore.ready
    .then(() => {
      if (!isNew(contactId, 'notification')) return undefined;
      return api.getProfile(contactId).then((profile) => {
        if (profile.kind === 'met') showConnected(profile, 'notification');
      });
    })
    .catch(() => undefined);
});
