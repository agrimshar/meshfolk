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
  /** Scan, under the viewfinder (F11). */
  scanCaption: 'It connects as soon as it reads.',
  showMyCode: 'Show my code',
  /** Scan, the flashlight button (F11, native only). The label says what a press does. */
  torchTurnOn: 'Turn on flashlight',
  torchTurnOff: 'Turn off flashlight',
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
  /** Connected after an introduced connection became met (F22 `upgraded`); in place of her sentence. */
  upgradedLine: "You've met in person. You're fully connected now.",
  /** Already connected (F22 `already`): the scanner's popup, the owner's toast. */
  already: {
    title: (name: string) => `You're already connected with ${name}`,
    message: 'Message',
    viewProfile: 'View profile',
    viewProfileLabel: (name: string) => `View ${name}'s profile`,
    toast: (name: string) => `Already connected with ${name}.`,
  },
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
/** The next code is fetched when the code on screen has this many seconds left, or less (F21). */
export const CODE_REFRESH_AT_S = 3;
/** After a failed fetch (offline, server), wait this long before the next try. */
export const CODE_RETRY_MS = 5_000;
/** After rate_limited, wait this long, then try once more (F21: "retries once after 60 seconds"). */
export const CODE_RATE_LIMIT_RETRY_MS = 60_000;

/** My live code, kept in memory (queryKeys.qrToken). expiresAt is on the device clock (localExpiry). */
export type MyCode = { token: string; expiresAt: number };

/**
 * Should Meet fetch a new code now (F21)? Only while Meet is active (focused, app in the
 * foreground, page visible), never while a fetch runs, never inside the wait after a failure
 * (5 s, or 60 s after rate_limited), and then only when there is no code or the code has 3 s
 * or less left. A code scanned by someone is dropped from the cache (connected.ts), so it
 * counts as "no code".
 */
export function shouldFetchCode(s: {
  active: boolean;
  code: MyCode | null;
  fetching: boolean;
  failedAt: number | null;
  rateLimited: boolean;
  now: number;
}): boolean {
  if (!s.active || s.fetching) return false;
  if (s.failedAt !== null && s.now < s.failedAt + (s.rateLimited ? CODE_RATE_LIMIT_RETRY_MS : CODE_RETRY_MS)) {
    return false;
  }
  return s.code === null || s.code.expiresAt - s.now <= CODE_REFRESH_AT_S * 1000;
}

/** The code to show: none in its last second (CODE_SWITCH_AT_S), so a dying code is never on screen. */
export function visibleCode(code: MyCode | null, now: number): MyCode | null {
  return code && code.expiresAt - now > CODE_SWITCH_AT_S * 1000 ? code : null;
}

/**
 * The server notifies the scanner too. A notification about the person I just redeemed with
 * (inside windowMs) is the echo of my own scan: my code was not used, so it stays.
 */
export function isOwnRedeemEcho(
  last: { contactId: string; at: number } | null,
  contactId: string,
  now: number,
  windowMs: number,
): boolean {
  return last !== null && last.contactId === contactId && now - last.at < windowMs;
}

/** A second bump result for the person last shown inside this window opens nothing (bump handoff). */
export const BUMP_REPEAT_MS = 5_000;

/** The last Connected popup this device showed. Kept across a reload (src/features/meet/connected.ts). */
export type LastConnected = { contactId: string; at: number; closed: boolean };

/**
 * Should this Connected popup open? Both people get a `connected` notification, so the scanner
 * hears of the same connection twice (redeem, then the notification), and catch-up replays a
 * recent notification after a reload.
 * - The popup already shows this person: no (no second popup, no second haptic).
 * - A scan ('scan', also a redeemed link): yes. It is the answer to what I just did.
 * - A bump ('bump'): as a scan, but not for the person last shown less than BUMP_REPEAT_MS
 *   ago, closed or not (the bump reply and a status poll can both report the same match).
 * - A notification for the person last shown, inside windowMs (CONNECTED_REPLAY_MS): only if
 *   that popup was never closed (the app reloaded while it was open). Else yes.
 */
export function connectedIsNew(input: {
  contactId: string;
  source: 'scan' | 'bump' | 'notification';
  showingId: string | null;
  last: LastConnected | null;
  now: number;
  windowMs: number;
}): boolean {
  const { contactId, source, showingId, last, now, windowMs } = input;
  if (showingId === contactId) return false;
  if (source === 'scan') return true;
  if (source === 'bump') return !last || last.contactId !== contactId || now - last.at >= BUMP_REPEAT_MS;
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

/** What a scan that connects did (F22). The popup is the same for all three; upgraded adds a line. */
export type ConnectedOutcome = 'connected' | 'upgraded' | 'reconnected';

export type ConnectedVM = {
  contactId: string;
  firstName: string;
  face: number;
  title: string;
  /** Her one sentence; null if she has none (then show nothing in its place). */
  bio: string | null;
  /** "You've met in person. You're fully connected now." after an upgrade, shown in place of the sentence; else null. */
  metLine: string | null;
  tags: TagVM[];
  sayHelloLabel: string;
  closeLabel: string;
};

export function connectedVM(
  contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar' | 'bio' | 'tags'>,
  myTags: readonly string[] = [],
  outcome: ConnectedOutcome = 'connected',
): ConnectedVM {
  return {
    contactId: contact.id,
    firstName: contact.first_name,
    face: contact.avatar,
    title: `You're connected with ${contact.first_name}`,
    bio: contact.bio && contact.bio.trim() ? contact.bio.trim() : null,
    metLine: outcome === 'upgraded' ? meetCopy.upgradedLine : null,
    tags: tagChips(contact.tags, myTags),
    sayHelloLabel: meetCopy.sayHello,
    closeLabel: meetCopy.close,
  };
}

/** Already connected (F22): the scanner's small popup. */
export type AlreadyVM = {
  contactId: string;
  face: number;
  title: string;
  messageLabel: string;
  viewProfileLabel: string;
  viewProfileAccessibilityLabel: string;
};

export function alreadyVM(contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar'>): AlreadyVM {
  return {
    contactId: contact.id,
    face: contact.avatar,
    title: meetCopy.already.title(contact.first_name),
    messageLabel: meetCopy.already.message,
    viewProfileLabel: meetCopy.already.viewProfile,
    viewProfileAccessibilityLabel: meetCopy.already.viewProfileLabel(contact.first_name),
  };
}
