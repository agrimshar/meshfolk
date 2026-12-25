// Meet: copy and the pure rules for the live code, the scan and the Connected popup.
import type { ConnectedContact, RedeemResult, StoryFact } from '@/lib/api.types';
import { calendarDaysAgo, shortDate } from '@/lib/format';
import { formatTag } from '@/lib/tags';

export const meetCopy = {
  /** Meet (15, 54). */
  title: 'Your code.',
  /** Meet: first run (05), shown while I have no connections. */
  firstTitle: 'Meet your first person.',
  firstSub: "Start with someone you already know. They don't need the app: their phone's camera reads your code.",
  /** The same on one line, for a short window. */
  firstSubShort: 'No app needed, just their camera.',
  /** In place of a code, when none could be made. The next try comes by itself, so nothing asks for a press. */
  noCode: {
    offline: "You're offline.\nYour code is back when you are.",
    failed: "Your code didn't load.\nTrying again.",
  },
  /** The owner's toast when a phone camera opened my code: joining takes them a while. One line, so it leaves the next code free. */
  codeHeld: 'Scanned. Give them a moment.',
  scan: 'Scan',
  /** Said after "Scan" by a screen reader. */
  scanSpoken: 'Opens the camera to read their code.',
  /** Scan (16). */
  scanHint: 'Point at their code.',
  cameraLabel: 'Camera view. Scan a code',
  closeCamera: 'Close camera',
  /** Scan, under the viewfinder (F11). */
  scanCaption: 'It connects as soon as it reads.',
  /** In its place while another code stays in the picture. */
  scanForeign: "That's not a meshfolk code.",
  showMyCode: 'Show my code',
  /** Scan, the flashlight button (F11, native only). The label says what a press does. */
  torchTurnOn: 'Turn on flashlight',
  torchTurnOff: 'Turn off flashlight',
  /** Scan: no camera access (47). */
  cameraOff: {
    title: 'Camera access is off',
    body: "Turn it on in Settings to scan someone's code. You can still show yours.",
    action: 'Open Settings',
  },
  /** The same in a browser: it has no Settings to open, and asks once more at most. */
  cameraOffWeb: {
    title: 'Camera access is off',
    body: 'Allow the camera for this site in your browser, then try again. You can still show your code.',
    action: 'Try again',
  },
  /** Access was given and no picture came: no camera, or another app holds it. */
  cameraFailed: {
    title: "The camera didn't start",
    body: 'Another app may be using it. You can still show your code.',
    action: 'Try again',
  },
  /** Scan: a used, old or own code (48). */
  expired: {
    title: 'That code has expired',
    body: 'Codes change every minute. Ask them to open Meet again, then scan the new one.',
    action: 'Scan again',
    close: 'Close',
  },
  /** Connected (17, 55). Under my own face. */
  you: 'You',
  sayHello: 'Say hello',
  close: 'Close',
  /** Connected after an introduced connection became met (F22 `upgraded`); in place of her sentence. */
  upgradedLine: "You've met in person. You're fully connected now.",
  /** Someone I know already (F22 `already`; product rule "Met again"). */
  again: {
    title: 'Good to see you again',
    /** The second scan of one day records nothing. */
    sameDay: (name: string) => `You're already connected with ${name}`,
    lastMet: (name: string, when: string) => `You last met ${name} ${when}.`,
    done: 'Done',
    message: 'Message',
    messageLabel: (name: string) => `Message ${name}`,
    /** The owner's toast when their code is scanned a second time that day. */
    toast: (name: string) => `Already connected with ${name}.`,
  },
  /** Scan: under the person I just met, while the camera waits. */
  next: 'Next person',
} as const;

/** A code works once for 60 seconds (product rule 2). */
export const CODE_LIFETIME_S = 60;

/** "New code in 42s" (under the code). */
export function countdownText(secondsLeft: number): string {
  return `New code in ${secondsLeft}s`;
}

/** Said once by a screen reader when a code appears: what to do with it, for someone who cannot see it. The time is under the code (QRFrame). */
export const codeAnnouncement = 'Your code is on screen. Hold your phone up so they can scan it, or press Scan to read theirs.';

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

/** A Connected popup this device showed. Kept across a reload (src/features/meet/connected.ts). */
export type LastConnected = { contactId: string; at: number; closed: boolean };

/**
 * The popups shown inside windowMs, newest first, with this one added. Only the newest can still be
 * open: it took the place of the one before it.
 */
export function withShown(shown: readonly LastConnected[], next: LastConnected, windowMs: number): LastConnected[] {
  const before = shown.filter((other) => other.contactId !== next.contactId && next.at - other.at < windowMs);
  return [next, ...before.map((other) => ({ ...other, closed: true }))];
}

/**
 * Should this Connected popup open? Both people get a `connected` notification, so the scanner
 * hears of the same connection twice (redeem, then the notification), and catch-up replays a
 * recent notification after a reload.
 * - The popup already shows this person: no (no second popup, no second haptic).
 * - A scan ('scan', also a redeemed link): yes. It is the answer to what I just did.
 * - A bump ('bump'): as a scan, but not for a person shown less than BUMP_REPEAT_MS ago, closed
 *   or not (the bump reply and a status poll can both report the same match).
 * - A notification for a person shown inside windowMs: only if that popup was never closed (the
 *   app reloaded while it was open). Else yes.
 * `last` is the popup this person had (withShown), whoever came after.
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

/** The two people of a new connection, for <TieScene>. */
export type TieVM = {
  people: readonly [{ face: number; name: string }, { face: number; name: string }];
  /** Which of them is not me. */
  them: 0 | 1;
  seed: string;
};

/** One picture for both phones: the same order and the same knot on each. Only "You" stands under another face. */
export function tieOf(me: { id: string; face: number }, them: { id: string; face: number; name: string }): TieVM {
  const [mine, theirs] = [{ face: me.face, name: meetCopy.you }, { face: them.face, name: them.name }];
  const first = me.id < them.id;
  return {
    people: first ? [mine, theirs] : [theirs, mine],
    them: first ? 1 : 0,
    seed: first ? me.id + them.id : them.id + me.id,
  };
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

/** Met again: the popup on both phones, and the card on Scan. */
export type MetAgainVM = {
  contactId: string;
  firstName: string;
  face: number;
  title: string;
  /** "You last met Sam on Nov 20."; null for a second scan on one day, or when no earlier day is known. */
  line: string | null;
  doneLabel: string;
  messageLabel: string;
  messageAccessibilityLabel: string;
};

/** "on Nov 20", "yesterday", "earlier today". */
function dayWords(at: string, now: Date): string {
  const days = calendarDaysAgo(at, now);
  return days <= 0 ? 'earlier today' : days === 1 ? 'yesterday' : `on ${shortDate(at, now)}`;
}

/** Someone I know. `metAgain`: this scan recorded a new day; `lastMetAt`: the day before it. Nothing private: they see this screen too. */
export function metAgainVM(
  contact: Pick<ConnectedContact, 'id' | 'first_name' | 'avatar'>,
  { metAgain, lastMetAt }: { metAgain: boolean; lastMetAt: string | null },
  now: Date = new Date(),
): MetAgainVM {
  const { again } = meetCopy;
  return {
    contactId: contact.id,
    firstName: contact.first_name,
    face: contact.avatar,
    title: metAgain ? again.title : again.sameDay(contact.first_name),
    line: metAgain && lastMetAt ? again.lastMet(contact.first_name, dayWords(lastMetAt, now)) : null,
    doneLabel: again.done,
    messageLabel: again.message,
    messageAccessibilityLabel: again.messageLabel(contact.first_name),
  };
}

/** Scan, after a code was read: who it was, on the card over the camera. */
export type ScannedVM = {
  contactId: string;
  firstName: string;
  face: number;
  title: string;
  line: string | null;
  /** A new connection: the card ties the two (TieScene). */
  fresh: boolean;
  chatLabel: string;
  chatAccessibilityLabel: string;
};

export function scannedVM(result: RedeemResult, now: Date = new Date()): ScannedVM {
  const { contact, outcome } = result;
  if (outcome === 'already') {
    const again = metAgainVM(contact, { metAgain: result.met_again, lastMetAt: result.last_met_at }, now);
    return {
      contactId: contact.id,
      firstName: contact.first_name,
      face: contact.avatar,
      title: again.title,
      line: again.line,
      fresh: false,
      chatLabel: again.messageLabel,
      chatAccessibilityLabel: again.messageAccessibilityLabel,
    };
  }
  const vm = connectedVM(contact, [], outcome);
  return {
    contactId: contact.id,
    firstName: contact.first_name,
    face: contact.avatar,
    title: vm.title,
    line: vm.metLine,
    fresh: true,
    chatLabel: vm.sayHelloLabel,
    chatAccessibilityLabel: `${vm.sayHelloLabel} to ${vm.firstName}`,
  };
}

/** The day we met before the newest one, from our story (oldest first): the code's owner is told only that we met again. */
export function lastMetIn(story: readonly StoryFact[]): string | null {
  const days = story.filter((fact) => fact.kind === 'met' || fact.kind === 'met_again');
  return days.length > 1 ? days[days.length - 2].at : null;
}
