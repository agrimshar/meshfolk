// Meet: copy and the pure rules for the live code, the scan and the Connected popup.
import type { ConnectedContact } from '@/lib/api.types';
import { formatTag } from '@/lib/tags';

export const meetCopy = {
  /** Meet (15, 54). */
  title: 'Your code.',
  /** Meet: first run (05), shown while I have no connections. */
  firstTitle: 'Meet your first person.',
  firstSub: 'Show them your code, or scan theirs.',
  scan: 'Scan',
  /** Scan (16). */
  scanHint: 'Point at their code.',
  cameraLabel: 'Camera view. Scan a code',
  closeCamera: 'Close camera',
  /** Scan: no camera access (47). */
  cameraOff: {
    title: 'Camera access is off',
    body: "Turn it on in Settings to scan someone's code. You can still show yours.",
    openSettings: 'Open Settings',
    showMyCode: 'Show my code',
  },
  /** Scan: code expired (48), also after a /c/<token> link that did not work. */
  expired: {
    title: 'That code has expired',
    body: 'Codes change every minute. Ask them to open Meet again, then scan the new one.',
    action: 'Scan again',
    close: 'Close',
  },
  /** Connected (17, 55). */
  sayHello: 'Say hello',
  close: 'Close',
  /**
   * /c/<token> opened as a link: a link alone never connects (product rule 1: only a live code
   * scanned in person). The person confirms first. Words from the coordinator (security review).
   */
  connectLink: {
    title: 'Connect with this person?',
    body: "Someone's code brought you here. Connect only if you are with them now.",
    confirm: 'Connect',
    cancel: 'Not now',
  },
} as const;

/**
 * What /c/<token> does on arrival.
 * - 'nothing': inside a frame on the web (another page could trick a press): show the plain
 *   ground only; keep nothing, redeem nothing.
 * - 'wait': the session is not known yet.
 * - 'invalid': not a code at all: no request; Meet says "That code has expired" (signed in),
 *   or the person goes on to sign in.
 * - 'keep': signed out or onboarding: keep the token for after sign in (never redeemed by itself).
 * - 'confirm': signed in: ask "Connect with this person?"; only "Connect" redeems.
 */
export function connectLinkStep(input: {
  token: string | null;
  framed: boolean;
  session: 'loading' | 'error' | 'signedOut' | 'needsOnboarding' | 'ready';
}): 'nothing' | 'wait' | 'invalid' | 'keep' | 'confirm' {
  if (input.framed) return 'nothing';
  if (input.session === 'loading' || input.session === 'error') return 'wait';
  if (!input.token) return 'invalid';
  return input.session === 'ready' ? 'confirm' : 'keep';
}

/**
 * A token kept from before sign in, once the session is ready: older than the code's life
 * (60 s) it cannot work, so Meet says "That code has expired"; younger, the person goes to
 * /c/<token> and gets the same confirm as any link. Never redeemed by itself.
 */
export function keptTokenStep(savedAt: number, now: number): 'expired' | 'confirm' {
  return now - savedAt > CODE_LIFETIME_S * 1000 ? 'expired' : 'confirm';
}

/** A code works once for 60 seconds (product rule 2). */
export const CODE_LIFETIME_S = 60;

/** "New code in 42s" (under the code). */
export function countdownText(secondsLeft: number): string {
  return `New code in ${secondsLeft}s`;
}

/** Said once by a screen reader when a code appears: "Your code. New code in 42 seconds." */
export function countdownAnnouncement(secondsLeft: number): string {
  return `Your code. New code in ${secondsLeft} seconds.`;
}

/**
 * When the code stops working, on the device clock. The server's expires_at is used only if
 * the device clock agrees with it (within 5 s); otherwise the countdown would be wrong by
 * the clock difference, so 59 s from receipt is used (1 s spare for the round trip).
 */
export function localExpiry(expiresAtIso: string, receivedAt: number): number {
  const fallback = receivedAt + (CODE_LIFETIME_S - 1) * 1000;
  const server = new Date(expiresAtIso).getTime();
  if (Number.isFinite(server) && Math.abs(server - (receivedAt + CODE_LIFETIME_S * 1000)) < 5000) {
    return Math.min(server, receivedAt + CODE_LIFETIME_S * 1000);
  }
  return fallback;
}

/** Whole seconds left, 0 to 60 (rounded up, so the last second reads "1s"). */
export function secondsLeft(expiry: number, now: number): number {
  return Math.max(0, Math.min(CODE_LIFETIME_S, Math.ceil((expiry - now) / 1000)));
}

/** A code leaves the screen with this many seconds left, so a code in its last second is never shown. */
export const CODE_SWITCH_AT_S = 1;
/**
 * The next code is fetched this many seconds before the switch. Making a code does not end the
 * one on screen (create_qr_token keeps every code until its own expiry), so the old code stays
 * up while the next one loads and the link goes straight from one to the other. The cost: the
 * new code starts about 3 s short of 60.
 */
export const CODE_PREFETCH_S = 3;

/**
 * What the live code does on each one-second tick (useMyCode).
 * - left: seconds left on the code on screen, or null when there is none.
 * - 'advance': the code on screen is done; show the next one (or nothing, and load one).
 * - 'load': no code on screen and none loading: load one now.
 * - 'prefetch': the switch is near: load the next code in the background.
 * - 'wait': nothing to do.
 * retryDue is false while a failed load is backing off (20 s after rate_limited, else 5 s).
 */
export function codeTick(state: {
  left: number | null;
  hasNext: boolean;
  loading: boolean;
  retryDue: boolean;
}): 'advance' | 'load' | 'prefetch' | 'wait' {
  const canLoad = !state.loading && state.retryDue;
  if (state.left === null) return canLoad ? 'load' : 'wait';
  if (state.left <= CODE_SWITCH_AT_S) return 'advance';
  if (state.left <= CODE_SWITCH_AT_S + CODE_PREFETCH_S && !state.hasNext && canLoad) return 'prefetch';
  return 'wait';
}

/** The last Connected popup this device showed. Kept across a reload (src/features/meet/connected.ts). */
export type LastConnected = { contactId: string; at: number; closed: boolean };

/**
 * Should this Connected popup open? Both people get a `connected` notification, so the scanner
 * hears of the same connection twice (redeem, then the notification), and catch-up replays a
 * recent notification after a reload.
 * - The popup already shows this person: no (no second popup, no second haptic).
 * - A scan ('scan', also a redeemed link): yes. It is the answer to what I just did.
 * - A notification for the person last shown, inside windowMs (CONNECTED_REPLAY_MS): only if
 *   that popup was never closed (the app reloaded while it was open). Else yes.
 */
export function connectedIsNew(input: {
  contactId: string;
  source: 'scan' | 'notification';
  showingId: string | null;
  last: LastConnected | null;
  now: number;
  windowMs: number;
}): boolean {
  const { contactId, source, showingId, last, now, windowMs } = input;
  if (showingId === contactId) return false;
  if (source === 'scan') return true;
  if (!last || last.contactId !== contactId || now - last.at >= windowMs) return true;
  return !last.closed;
}

/**
 * The token inside a scanned code or an opened link: `<web>/c/<token>`, `meshfolk://c/<token>`,
 * `exp://host/--/c/<token>`, or a bare token. null for anything else (another app's QR code:
 * keep scanning). Tokens are base64url (32 random bytes).
 */
export function parseConnectToken(data: string): string | null {
  const text = data.trim();
  const fromPath = /(?:^|\/)c\/([A-Za-z0-9_%-]{16,256})(?:[/?#]|$)/.exec(text);
  const raw = fromPath ? fromPath[1] : /^[A-Za-z0-9_-]{16,256}$/.test(text) ? text : null;
  if (!raw) return null;
  try {
    const token = decodeURIComponent(raw);
    return /^[A-Za-z0-9_-]{16,256}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

export type TagVM = {
  /** Stored form, for keys and for sending. */
  tag: string;
  /** Sentence case, for the chip. */
  label: string;
  /** I have this tag too: TagChip tone "match"; otherwise "default". */
  shared: boolean;
};

/** Tags as chips, marking the ones I share. */
export function tagChips(tags: readonly string[], myTags: readonly string[] = []): TagVM[] {
  const mine = new Set(myTags);
  return tags.map((tag) => ({ tag, label: formatTag(tag), shared: mine.has(tag) }));
}

/** The Connected popup (17): "You're connected with Priya", her sentence and tags, Say hello. */
export type ConnectedVM = {
  contactId: string;
  firstName: string;
  face: number;
  title: string;
  /** Her one sentence; null if she has none (then show nothing in its place). */
  bio: string | null;
  tags: TagVM[];
  sayHelloLabel: string;
  closeLabel: string;
};

export function connectedVM(
  contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar' | 'bio' | 'tags'>,
  myTags: readonly string[] = [],
): ConnectedVM {
  return {
    contactId: contact.id,
    firstName: contact.first_name,
    face: contact.avatar,
    title: `You're connected with ${contact.first_name}`,
    bio: contact.bio && contact.bio.trim() ? contact.bio.trim() : null,
    tags: tagChips(contact.tags, myTags),
    sayHelloLabel: meetCopy.sayHello,
    closeLabel: meetCopy.close,
  };
}
