// Who I just met, on both phones: the Connected popup (17), Good to see you again, and the
// celebration (F12).
//
// - The one who acts learns the outcome from the call: a matched bump, a yes to "Nora scanned your
//   code", or a scan whose camera was closed meanwhile end in showRedeemResult(). A scan with the
//   camera still open shows the person on a card there instead (useScanner, noteMet()).
// - The other one learns it from a notification (src/lib/realtime/connections.ts emits
//   appEvents.connected). The listener below drops the used code, so Meet fetches the next one at
//   once (F21), loads the person and opens the same popup.
// - The server notifies the one who acted too. That echo opens no second popup (connectedIsNew) and
//   keeps the code (isOwnRedeemEcho).
// - Catch-up replays a recent notification after a reload. The last popup shown (person, time,
//   closed or not) is kept on the device, so each connection opens the popup once.
// MeetPopups shows whatever is in these stores, over any screen.
import type { ConnectedContact, MyProfile, RedeemResult } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { appEvents, CONNECTED_REPLAY_MS } from '@/lib/events';
import { haptics } from '@/lib/haptics';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';
import { createStore } from '@/lib/store';

import { celebrate } from './celebrate';
import {
  connectedIsNew,
  connectedVM,
  isOwnRedeemEcho,
  lastMetIn,
  meetCopy,
  metAgainVM,
  type ConnectedOutcome,
  type ConnectedVM,
  type LastConnected,
  type MetAgainVM,
} from './model';

/** What the calls answer: a scan and a bump also say whether we met again; a yes to a link ask does not. */
type Met = Pick<RedeemResult, 'outcome' | 'contact'> & Partial<Pick<RedeemResult, 'met_again' | 'last_met_at'>>;

export const connectedStore = createStore<ConnectedVM | null>(null);

/** Someone I know already, met again. */
export const metAgainStore = createStore<MetAgainVM | null>(null);

/**
 * A line about my code: scanned a second time that day by someone I know, or opened by somebody's
 * phone camera. MeetScreen shows it once, as a toast, and clears it.
 */
export const codeNoteStore = createStore<string | null>(null);

/** Whose knot closed on the screen last: a picture that comes back (after the note, under App lock) stands still and tells nothing. */
export const knotStore = createStore<string | null>(null);

/** The knot of the picture closed (TieScene onKnot): the one haptic and the chime, once for each connection. */
export function knotted(contactId: string) {
  if (knotStore.get() === contactId) return;
  knotStore.set(contactId);
  celebrate();
}

/** The last Connected popup shown on this device. Persisted so a reload does not replay it. */
const lastConnectedStore = createStore<LastConnected | null>(null, { persistKey: 'last-connected' });

/** My last scan, bump or yes. In memory: after a reload the echo costs at most one extra code. */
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
 * Open the Connected popup with this person. Its picture ties the two and celebrates (knotted).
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
  knotStore.set(null);
  connectedStore.set(connectedVM(contact, myTags(), outcome));
  lastConnectedStore.set({ contactId: contact.id, at: Date.now(), closed: false });
}

/** Close the popup (Close, or Say hello on its way to the chat). It does not open again for this connection. */
export function closeConnected() {
  connectedStore.set(null);
  lastConnectedStore.set((last) => (last && !last.closed ? { ...last, closed: true } : last));
}

/** One light tap and the popup: no picture, no sound. */
function showMetAgain(vm: MetAgainVM) {
  if (metAgainStore.get()?.contactId === vm.contactId) return;
  metAgainStore.set(vm);
  haptics.light();
}

export function closeMetAgain() {
  metAgainStore.set(null);
}

export function clearCodeNote() {
  codeNoteStore.set(null);
}

/** After my own matched bump, my own yes to someone who scanned my code, or a scan whose camera is gone. */
export function showRedeemResult(result: Met, source: 'scan' | 'bump' = 'scan') {
  const { outcome, contact } = result;
  lastRedeem = { contactId: contact.id, at: Date.now() };
  if (outcome === 'already') {
    showMetAgain(metAgainVM(contact, { metAgain: result.met_again ?? false, lastMetAt: result.last_met_at ?? null }));
  } else {
    showConnected(contact, source, outcome);
  }
}

/** The camera shows this person itself (useScanner): the server's echo of the scan opens nothing. */
export function noteMet({ outcome, contact }: RedeemResult) {
  lastRedeem = { contactId: contact.id, at: Date.now() };
  if (outcome === 'already') {
    haptics.light();
    return;
  }
  lastConnectedStore.set({ contactId: contact.id, at: Date.now(), closed: true });
  knotStore.set(null);
}

/** They said yes to the ask I sent through a link; heard by asking, in case the notification was missed. */
export function showAccepted(contact: ConnectedContact) {
  void lastConnectedStore.ready.then(() => showConnected(contact, 'notification'));
}

/** My code was used: drop it. Meet fetches the next one at once if it is open (useMyCode, F21). */
function replaceMyCode() {
  void queryClient.resetQueries({ queryKey: queryKeys.qrToken, exact: true });
}

/** Our story has the day before this one. Without it the popup says no date. */
async function showMetAgainWith(contactId: string) {
  const [profile, story] = await Promise.all([api.getProfile(contactId), api.getStory(contactId).catch(() => [])]);
  showMetAgain(metAgainVM(profile, { metAgain: true, lastMetAt: lastMetIn(story) }));
}

// They read a page now, then join: without a word the owner sees only that the code changed.
appEvents.codeHeld.on(() => codeNoteStore.set(meetCopy.codeHeld));

appEvents.connected.on(({ contactId, source, outcome, metAgain, live }) => {
  if (source !== 'notification') return;
  if (outcome === 'already') {
    // Only the code's owner (or the other bump) gets this one.
    replaceMyCode();
    if (!live) return;
    if (metAgain) {
      // After a bump both phones hear it from their own call as well.
      if (isOwnRedeemEcho(lastRedeem, contactId, Date.now(), CONNECTED_REPLAY_MS)) return;
      void showMetAgainWith(contactId).catch(() => undefined);
      return;
    }
    void api
      .getProfile(contactId)
      .then((profile) => codeNoteStore.set(meetCopy.again.toast(profile.first_name)))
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
