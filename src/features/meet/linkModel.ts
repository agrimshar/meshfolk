// A code opened as a link (/c/<token>): its copy and its rules, pure.
//
// The page uses the code up the moment it is really on screen and keeps a claim on this device
// (KeptCode). With the claim a person can join first, and ask the code's owner to connect
// afterwards. The page never says whose code it was: it does not know.
import { laterSpoken } from '@/lib/format';

export const linkCopy = {
  /** Under the join title while the app itself is still on its way (LoadingSign.web.tsx). True for a person who has an account too. */
  opening: 'Meshfolk is a private app for the people you meet in person. It opens in a moment.',
  /** Signed out: the page a phone camera opens. */
  join: {
    title: 'You scanned a Meshfolk code.',
    body: 'Join to connect. Meshfolk is a private app for the people you meet in person.',
    /** The code had been used, or it was more than three minutes old. */
    over: 'Join, then let them scan your code. The one you scanned has changed since.',
  },
  /** Signed in: the press that asks. `joined` right after signing in from this page. */
  connect: {
    title: 'Connect with them?',
    joinedTitle: (name: string) => (name ? `You're in, ${name}.` : "You're in."),
    body: 'They see your first name and picture, and say yes on their phone.',
    /** Under "You're in, Nora.", which does not ask for anything yet. */
    joinedBody: 'Now press Connect. They see your first name and picture, and say yes on their phone.',
    confirm: 'Connect',
    cancel: 'Not now',
  },
  waiting: {
    title: 'Waiting for their yes',
    /** Most of the time they stand next to each other: this gets the yes soonest. */
    body: 'Ask them to press Connect on their phone.',
    /** `at`: "9:40 PM tomorrow". */
    until: (at: string) => `You don't have to wait here. They have until ${at}.`,
    getApp: 'Get the app',
    showMyCode: 'Show my code',
  },
  /** 24 hours without a yes: a no, a block and silence read the same. */
  closed: {
    title: 'That one has closed',
    body: 'Next time you meet, scan their code or show them yours.',
    showMyCode: 'Show my code',
  },
  /** Signed in, and the code no longer works. */
  over: {
    title: 'That code has changed',
    body: 'Codes change every minute. Let them scan yours, or scan their new one.',
    showMyCode: 'Show my code',
    scan: 'Scan',
  },
  /** The page asks by itself every few seconds while the code lives, so there is nothing to press. */
  offline: "You're offline. This page goes on when you're back.",
  /** On Meet, for someone who joined from a code that is over by now. */
  arrival: { title: "You're in.", sub: 'Now let them scan your code.' },
} as const;

/** What this device keeps of a code it opened. It dies with sign-out, like every local store. */
export type KeptCode = {
  /** The code in the link: a reload finds its claim here instead of using the code twice. */
  token: string;
  /** Null: the code no longer worked. */
  claim: string | null;
  /** On this device's clock: the claim can be used until then. */
  until: number;
  /** Opened while signed out: the person joined, or signed in, because of it. */
  joining: boolean;
  /** When I asked the owner; null before "Connect". */
  askedAt: number | null;
};

/** The server keeps a claim this long. */
export const CLAIM_LIFETIME_MS = 30 * 60_000;
/** An ask waits this long for a yes. */
export const ASK_LIFETIME_MS = 24 * 60 * 60_000;

/** When a claim ends, on the device's clock: the server's time only where the two clocks agree. */
export function claimUntil(expiresAtIso: string, receivedAt: number): number {
  const latest = receivedAt + CLAIM_LIFETIME_MS;
  const server = new Date(expiresAtIso).getTime();
  return Number.isFinite(server) && Math.abs(server - latest) < 60_000 ? Math.min(server, latest) : latest - 60_000;
}

/** Can "Connect" still be pressed with it? */
export function claimIsGood(kept: KeptCode | null, now: number): boolean {
  return kept !== null && Boolean(kept.claim) && !kept.askedAt && now < kept.until;
}

type Session = 'loading' | 'error' | 'signedOut' | 'needsOnboarding' | 'ready' | 'suspended';

/**
 * Use the code up now? Once for each code, and only when a person really looks at the page: not in
 * a frame, not while the page is prerendered or in a background tab (`visible`), and never again
 * for a code this device has kept.
 */
export function shouldClaim(i: {
  token: string | null;
  framed: boolean;
  visible: boolean;
  keptRead: boolean;
  session: Session;
  kept: KeptCode | null;
}): boolean {
  if (!i.token || i.framed || !i.visible || !i.keptRead) return false;
  if (i.session === 'loading' || i.session === 'error') return false;
  return i.kept?.token !== i.token;
}

/**
 * What /c/<token> shows.
 * - nothing: inside a frame on the web (another page could trick a press).
 * - wait: the session, or what this device kept, is not known yet.
 * - join: signed out. finish: on the way through onboarding, which goes on elsewhere.
 * - connect: signed in, with a claim (or while it is on its way: `held` false).
 * - waiting: asked. over: the code or its claim no longer works.
 */
export type LinkView = 'nothing' | 'wait' | 'join' | 'finish' | 'connect' | 'waiting' | 'over';

export function linkView(i: {
  token: string | null;
  framed: boolean;
  keptRead: boolean;
  session: Session;
  kept: KeptCode | null;
  now: number;
}): { view: LinkView; held: boolean } {
  const kept = i.kept?.token === i.token ? i.kept : null;
  const held = claimIsGood(kept, i.now);
  const at = (view: LinkView) => ({ view, held });
  if (i.framed) return at('nothing');
  if (i.session === 'loading' || i.session === 'error' || !i.keptRead) return at('wait');
  if (i.session === 'signedOut') return at('join');
  if (i.session === 'needsOnboarding') return at('finish');
  if (kept?.askedAt) return at('waiting');
  if (!i.token || (kept && !held)) return at('over');
  return at('connect');
}

/** Signed out: does the page say that the code is over? Only once that is known. */
export function joinIsOver(token: string | null, kept: KeptCode | null, now: number): boolean {
  if (!token) return true;
  return kept !== null && kept.token === token && !claimIsGood(kept, now);
}

/**
 * What to do with a kept code when the person is in (after sign in, sign-up or a reload).
 * - connect: go to its page, where "Connect" waits.
 * - asked: nothing to press; see what became of it.
 * - arrive: they joined because of it and it is over by now: "You're in. Now let them scan your code."
 * - forget: it is over, and they had an account all along.
 */
export function afterSignIn(kept: KeptCode, now: number): 'connect' | 'asked' | 'arrive' | 'forget' {
  if (kept.askedAt) return 'asked';
  if (claimIsGood(kept, now)) return 'connect';
  return kept.joining ? 'arrive' : 'forget';
}

/** "You don't have to wait here. They have until 9:40 PM tomorrow." The time never breaks before its "PM". */
export function waitingUntil(closesAt: string | null, askedAt: number, now: number): string {
  return linkCopy.waiting.until(laterSpoken(closesAt ?? askedAt + ASK_LIFETIME_MS, now).replace(/ (AM|PM)\b/, '\u00a0$1'));
}

/**
 * Where "Get the app" goes: the store of the phone that opened the page. Null where there is
 * nothing to get: inside the app, on a computer, or before the app is in that store.
 */
export function appStoreLink(i: { web: boolean; userAgent: string; ios: string | null; android: string | null }): string | null {
  if (!i.web) return null;
  if (/android/i.test(i.userAgent)) return i.android;
  return /iphone|ipad|ipod/i.test(i.userAgent) ? i.ios : null;
}
