// The Connected popup (17) and Already connected (F22) on both phones, the celebration (F12),
// and the expired-code popup after a link.
//
// - The scanner learns the outcome from redeemQrToken() (useScanner, useConnectLink, the pending
//   link after sign in) and calls showRedeemResult(): connected, reconnected or upgraded open the
//   Connected popup and celebrate (celebrate.ts); already opens the small Already popup with one
//   light haptic.
// - The code's owner learns it from a notification (src/lib/realtime.ts emits
//   appEvents.connected). The listener below drops the owner's code, so Meet fetches the next one
//   at once (F21), then loads the contact and calls showConnected(), or for `already` sets the
//   toast "Already connected with Sam." (live notifications only).
// - A matched bump (useBump) comes through showRedeemResult(result, 'bump') the same way.
// - The server notifies the scanner too. That echo opens no second popup (connectedIsNew) and
//   keeps the scanner's own code (isOwnRedeemEcho).
// - Catch-up replays a recent notification after a reload. The last popup shown (person, time,
//   closed or not) is kept on the device, and connectedIsNew() (model.ts) lets each connection
//   open the popup once.
// The Meet screen shows whatever is in these stores.
import type { ConnectedContact, MyProfile, RedeemResult } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { appEvents, CONNECTED_REPLAY_MS } from '@/lib/events';
import type { ShownError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';
import { createStore } from '@/lib/store';

import { celebrate } from './celebrate';
import {
  alreadyVM,
  connectedIsNew,
  connectedVM,
  isOwnRedeemEcho,
  meetCopy,
  type AlreadyVM,
  type ConnectedOutcome,
  type ConnectedVM,
  type LastConnected,
} from './model';

export const connectedStore = createStore<ConnectedVM | null>(null);

/** The scanner's Already connected popup (F22). */
export const alreadyStore = createStore<AlreadyVM | null>(null);

/** The owner's toast after an `already` scan of their code (F22). MeetScreen shows it once and clears it. */
export const alreadyToastStore = createStore<string | null>(null);

/** The last Connected popup shown on this device. Persisted so a reload does not replay it. */
const lastConnectedStore = createStore<LastConnected | null>(null, { persistKey: 'last-connected' });

/** A /c/<token> link that did not work: Meet shows "That code has expired". */
export const linkProblemStore = createStore<ShownError | null>(null);

/** My last redeem (scan or link). In memory: after a reload the echo costs at most one extra code. */
let lastRedeem: { contactId: string; at: number } | null = null;

function myTags(): string[] {
  const mine = queryClient
    .getQueriesData<MyProfile | null>({ queryKey: ['profile', 'me'] })
    .map(([, data]) => data)
    .find((d): d is MyProfile => Boolean(d));
  return mine?.tags ?? [];
}

function isNew(contactId: string, source: 'scan' | 'bump' | 'notification'): boolean {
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
 * Open the Connected popup with this person and celebrate (haptics and chime, celebrate.ts).
 * source: 'scan' after my own redeem (scan or link), 'bump' after my own matched bump
 * (useBump), 'notification' when the server tells me.
 * Does nothing if this connection already had its popup (see connectedIsNew).
 */
export function showConnected(
  contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar' | 'bio' | 'tags'>,
  source: 'scan' | 'bump' | 'notification' = 'scan',
  outcome: ConnectedOutcome = 'connected',
) {
  if (!isNew(contact.id, source)) return;
  connectedStore.set(connectedVM(contact, myTags(), outcome));
  lastConnectedStore.set({ contactId: contact.id, at: Date.now(), closed: false });
  celebrate();
}

/** Close the popup (Close, or Say hello on its way to the chat). It does not open again for this connection. */
export function closeConnected() {
  connectedStore.set(null);
  lastConnectedStore.set((last) => (last && !last.closed ? { ...last, closed: true } : last));
}

/** I scanned someone I am already connected with (F22): the small popup and one light tap. No sound, no confetti. */
export function showAlready(contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar'>) {
  alreadyStore.set(alreadyVM(contact));
  haptics.light();
}

export function closeAlready() {
  alreadyStore.set(null);
}

export function clearAlreadyToast() {
  alreadyToastStore.set(null);
}

/** After my own redeem (Scan, or "Connect" on a link), or my own matched bump (source 'bump'). */
export function showRedeemResult({ outcome, contact }: RedeemResult, source: 'scan' | 'bump' = 'scan') {
  lastRedeem = { contactId: contact.id, at: Date.now() };
  if (outcome === 'already') showAlready(contact);
  else showConnected(contact, source, outcome);
}

/** My code was used: drop it. Meet fetches the next one at once if it is open (useMyCode, F21). */
function replaceMyCode() {
  void queryClient.resetQueries({ queryKey: queryKeys.qrToken, exact: true });
}

appEvents.connected.on(({ contactId, source, outcome, live }) => {
  if (source !== 'notification') return;
  if (outcome === 'already') {
    // Only the code's owner gets this one: my code was scanned by a connection.
    replaceMyCode();
    if (!live) return;
    void api
      .getProfile(contactId)
      .then((profile) => alreadyToastStore.set(meetCopy.already.toast(profile.first_name)))
      .catch(() => undefined);
    return;
  }
  if (!isOwnRedeemEcho(lastRedeem, contactId, Date.now(), CONNECTED_REPLAY_MS)) replaceMyCode();
  // Wait for the kept record, skip a popup already shown, then load the new contact (a met
  // profile carries the sentence).
  void lastConnectedStore.ready
    .then(() => {
      if (!isNew(contactId, 'notification')) return undefined;
      return api.getProfile(contactId).then((profile) => {
        if (profile.kind === 'met') showConnected(profile, 'notification', outcome);
      });
    })
    .catch(() => undefined);
});
