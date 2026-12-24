// A code opened as a link (/c/<token>), kept on this device from the moment the page is on screen
// until the person has asked its owner, and until that ask is settled. It outlives a reload, the
// Google redirect, sign-up and the name step, and ends with sign-out (every local store does).
// What each state means: linkModel.ts. A link never connects anybody by itself: only the press on
// "Connect" asks, and only the owner's yes connects.
import { api } from '@/lib/backend';
import { errorCode } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { nav, routes } from '@/lib/nav';
import { createStore, useStore } from '@/lib/store';

import { showAccepted, showRedeemResult } from './connected';
import { afterSignIn, claimIsGood, claimUntil, type KeptCode } from './linkModel';

export const pendingConnectStore = createStore<KeptCode | null>(null, { persistKey: 'pending-connect' });

/** "You're in. Now let them scan your code.": Meet says so until the person goes elsewhere or meets someone. */
export const arrivalStore = createStore(false);

/** The code whose page is open now, so nobody is sent to the page they are on. */
let pageOpen: string | null = null;
/** The code just forgotten: neither its page on the way out nor a claim still under way brings it back. */
let forgotten: string | null = null;
export function noteLinkPage(token: string | null) {
  pageOpen = token;
  if (token) forgotten = null;
}

let claiming: { token: string; answered: Promise<boolean> } | null = null;

/**
 * Use the code up, once, and keep the claim. A code that no longer works is kept too, as over.
 * False: no answer came (offline), and trying again can still work while the code lives.
 */
export function claimCode(token: string, joining: boolean): Promise<boolean> {
  if (claiming?.token === token) return claiming.answered;
  if (forgotten === token) return Promise.resolve(true);
  const answered = claimOnce(token, joining).finally(() => {
    claiming = null;
  });
  claiming = { token, answered };
  return answered;
}

async function claimOnce(token: string, joining: boolean): Promise<boolean> {
  try {
    const { claim, expires_at } = await api.claimQrToken(token);
    if (forgotten === token) return true;
    pendingConnectStore.set({ token, claim, until: claimUntil(expires_at, Date.now()), joining, askedAt: null });
  } catch (error) {
    const code = errorCode(error);
    if (code === 'network' || code === 'unknown') return false;
    if (forgotten === token) return true;
    pendingConnectStore.set({ token, claim: null, until: Date.now(), joining, askedAt: null });
  }
  return true;
}

/** "Connect": ask the code's owner. Someone I know already needs no asking. Throws when it did not reach the server. */
export async function askOwner(): Promise<'asked' | 'met' | 'over'> {
  const kept = pendingConnectStore.get();
  if (!kept?.claim || !claimIsGood(kept, Date.now())) return 'over';
  try {
    const answer = await api.askToConnect(kept.claim);
    if (answer.status === 'already') {
      forgetCode();
      showRedeemResult({ outcome: 'already', contact: answer.contact });
      return 'met';
    }
    pendingConnectStore.set({ ...kept, askedAt: Date.now() });
    return 'asked';
  } catch (error) {
    if (errorCode(error) !== 'not_allowed') throw error;
    pendingConnectStore.set({ ...kept, claim: null });
    return 'over';
  }
}

/** "Not now", or the ask is settled. */
export function forgetCode(token = pageOpen) {
  forgotten = token;
  pendingConnectStore.reset();
}

/** Asked a while ago, from a page that is closed now. If they said yes: `celebrate`, unless somebody does already. */
async function settleAsk(kept: KeptCode, celebrate = true): Promise<void> {
  const ask = await api.myLinkAsk();
  if (ask?.status === 'asked') return;
  await whenMounted(() => {
    if (pageOpen === kept.token) return; // Its own page is open again and says how it ended.
    // Another code may have been opened meanwhile: that one stays.
    if (pendingConnectStore.get() === kept) forgetCode(kept.token);
    if (celebrate && ask?.status === 'connected') showAccepted(ask.contact);
  });
}

/** A connection was made: is it the yes to my ask? Then the next start of the app must not celebrate it again. */
function heardOfOne(celebrate: boolean) {
  const kept = pendingConnectStore.get();
  if (kept?.askedAt) settleAsk(kept, celebrate).catch(() => undefined);
}
// This one opens the popup itself (connected.ts).
appEvents.connected.on(({ source, outcome }) => {
  arrivalStore.set(false);
  if (source === 'notification' && outcome !== 'already') heardOfOne(false);
});
appEvents.linkYes.on(() => heardOfOne(true));

/** Joined because of a code that is over by now: Meet, with their own code and one line about it. */
export function arriveOnMeet() {
  arrivalStore.set(true);
  const from = pageOpen;
  forgetCode();
  // From the name step the gate went to Meet already: a second Meet in its place would end the line.
  if (from) nav.replace(routes.meet);
  else nav.dismissTo(routes.meet);
}

/**
 * Navigate once the root navigator is mounted. Right after sign in the gate shows nothing
 * while the profile loads, then mounts the navigator and sends the person to their start
 * screen; expo-router throws if asked to navigate before that. So wait a moment, and try
 * again for a few seconds if it is still not mounted.
 */
async function whenMounted(go: () => void): Promise<void> {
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

/** Called by the session when ready (src/features/auth/AppSync.tsx): go on with a kept code. Never asks by itself. */
export async function consumePendingConnect(): Promise<void> {
  await pendingConnectStore.ready;
  const kept = pendingConnectStore.get();
  if (!kept) return;
  const step = afterSignIn(kept, Date.now());
  if (step === 'asked') return settleAsk(kept).catch(() => undefined);
  if (step === 'forget') return forgetCode();
  await whenMounted(() => {
    // In that moment the person may have pressed on its page already: nothing takes them back.
    if (pendingConnectStore.get() !== kept) return;
    if (step === 'arrive') arriveOnMeet();
    else if (pageOpen !== kept.token) nav.replace(routes.connect(kept.token));
  });
}

/**
 * Where a person who just signed in goes on, for the gate and for onboarding: the page of the
 * code they opened. Null: the usual start. With one, a first name is all they need before it.
 */
export function useCodePage(): string | null {
  const kept = useStore(pendingConnectStore);
  return kept?.claim && !kept.askedAt ? routes.connect(kept.token) : null;
}
