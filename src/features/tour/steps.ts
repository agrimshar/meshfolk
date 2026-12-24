// The guided tour's steps, its words, and when a part of it shows. Pure: steps.test.ts.
//
// It explains only what is on the screen now, in three parts, each once: the two things on Meet,
// the search bar the first time there is one, and the first request that waits for an answer.
// "Replay tour" walks through everything that is there to point at.
import { routes } from '@/lib/routes';

/** A view the tour can point at. Registered with useTourTarget (targets.ts). */
export type TourTargetId =
  | 'meetCode'
  | 'meetScan'
  | 'networkMe'
  | 'networkProfile'
  | 'networkSearch'
  | 'inboxSegments'
  | 'inboxRequest'
  | 'networkAllPeople';

/** The tab root a step shows on. The tour shows only on these three paths. */
export type TourPath = typeof routes.meet | typeof routes.network | typeof routes.inbox;

export type TourStep = {
  path: TourPath;
  /** The first registered and drawn one is the target. None drawn: the card shows centred, no cut-out. */
  targets: readonly TourTargetId[];
  /**
   * What a tap in the cut-out does.
   * - pass: the target gets the tap (nothing that leaves the step's screen), and the tour moves on.
   * - catch: the tour moves on and the target does not get the tap. Scan would open the
   *   camera, your face would open Your profile, the search bar would raise the keyboard.
   */
  tap: 'pass' | 'catch';
  /** The Meet code scrolls: the tour scrolls it to show the target with room for the card. */
  scroller?: 'meet';
  title: string;
  sentence: string;
};

const CODE: TourStep = {
  path: routes.meet,
  targets: ['meetCode'],
  tap: 'pass',
  scroller: 'meet',
  title: 'Your code',
  sentence: "Show it to someone you've just met. It changes every minute.",
};
const SCAN: TourStep = {
  path: routes.meet,
  targets: ['meetScan'],
  tap: 'catch',
  scroller: 'meet',
  title: 'Scan theirs',
  sentence: 'One scan connects you both.',
};
const PEOPLE: TourStep = {
  path: routes.network,
  // An empty network has no bloom: the avatar next to the title is "you" there.
  targets: ['networkMe', 'networkProfile'],
  tap: 'catch',
  title: 'Your people',
  sentence: 'Everyone you meet grows from here. Tap yourself for your profile and settings.',
};
const SEARCH: TourStep = {
  path: routes.network,
  targets: ['networkSearch'],
  tap: 'catch',
  title: 'Ask for help',
  sentence: "Say what you need. You'll see who can help, or who may know someone.",
};
const REQUEST: TourStep = {
  path: routes.inbox,
  targets: ['inboxRequest'],
  tap: 'catch',
  // True for both kinds: an ask of mine to answer, and an introduction somebody wants to make.
  title: 'Yours to answer',
  sentence: "Yes or no, both are fine. If it's a no, nobody is told.",
};
const INBOX: TourStep = {
  path: routes.inbox,
  targets: ['inboxSegments'],
  tap: 'pass',
  title: 'Chats and requests',
  sentence: 'Introductions and messages land here.',
};
const ALL_PEOPLE: TourStep = {
  path: routes.network,
  targets: ['networkAllPeople'],
  tap: 'pass',
  title: "Everyone you've met",
  sentence: 'Find anyone in one list.',
};

/** The parts that show by themselves, each once per person. */
export type HintId = 'meet' | 'search' | 'request';
export const HINTS: Record<HintId, readonly TourStep[]> = {
  meet: [CODE, SCAN],
  search: [SEARCH],
  request: [REQUEST],
};
export const HINT_IDS = Object.keys(HINTS) as HintId[];

/** "Replay tour": every step whose target is there. With nobody met, Network has no search and no list. */
export function replaySteps(met: boolean): readonly TourStep[] {
  return met ? [CODE, SCAN, PEOPLE, SEARCH, INBOX, ALL_PEOPLE] : [CODE, SCAN, PEOPLE, INBOX];
}

export const tourCopy = {
  next: 'Next',
  done: 'Done',
  /** The one button of a part with one step. */
  gotIt: 'Got it',
  back: 'Back',
  skip: 'Skip tour',
  /** The row in Settings. */
  replay: 'Replay tour',
  /** "2 of 6"; a part with one step does not count. */
  count: (index: number, of: number) => (of > 1 ? `${index + 1} of ${of}` : null),
} as const;

/** The three tab roots. On any other path (Your profile, a chat, Scan, a code link) the tour waits, hidden. */
export function isTourPath(path: string): path is TourPath {
  return path === routes.meet || path === routes.network || path === routes.inbox;
}

/**
 * A part starts by itself only after the person has stayed this long on its tab with its target
 * drawn: right after joining, a scanned code can send them on at once (pendingConnect.ts).
 */
export const HINT_AFTER_MS = 700;

/** What this device remembers (tourDone.ts): whose tour it was, and the parts that person has seen. */
export type Seen = { userId: string; seen: readonly HintId[] } | null;

/** The stored text. A bare account id is how "the whole tour is done" was kept before the parts. */
export function parseSeen(raw: string | null): Seen {
  if (!raw) return null;
  if (!raw.startsWith('{')) return { userId: raw, seen: HINT_IDS };
  try {
    const value = JSON.parse(raw) as { userId?: unknown; seen?: unknown };
    if (typeof value.userId !== 'string' || !Array.isArray(value.seen)) return null;
    const seen: unknown[] = value.seen;
    return { userId: value.userId, seen: HINT_IDS.filter((id) => seen.includes(id)) };
  } catch {
    return null;
  }
}

/** Another part seen by `userId`; what someone else saw here before them does not count. */
export function addSeen(before: Seen, userId: string, hints: readonly HintId[]): NonNullable<Seen> {
  const had = before?.userId === userId ? before.seen : [];
  return { userId, seen: HINT_IDS.filter((id) => had.includes(id) || hints.includes(id)) };
}

/**
 * The parts this person has not seen. The device they started on knows each part. Any other device
 * only knows from the server that the tour was begun (profiles.tour_done_at), and stays quiet.
 */
export function hintsLeft(userId: string | undefined, tourDoneAt: string | null | undefined, here: Seen): readonly HintId[] {
  if (!userId || tourDoneAt === undefined) return [];
  if (here?.userId === userId) return HINT_IDS.filter((id) => !here.seen.includes(id));
  return tourDoneAt === null ? HINT_IDS : [];
}

export type HintInput = {
  /** The gate says ready and there is a profile row. */
  onboarded: boolean;
  /**
   * The profile query's fetchStatus. Not 'idle': wait, the server may say it was seen (another
   * device). 'paused' is a fetch that waits for the network: offline, the tour waits too. The
   * app fetches the profile again at every start (refreshAfterRestore in src/lib/query.ts), so
   * nothing starts by itself on a cached "not seen". A fetch that failed is 'idle': the cached
   * profile decides.
   */
  profileFetch: 'fetching' | 'paused' | 'idle';
  /** What this device remembers has been read. */
  localRead: boolean;
  left: readonly HintId[];
  /** Something of the tour already runs. */
  running: boolean;
  /**
   * Something else has the screen, or is about to: a popup is or was open on this visit to the
   * tab, someone waits for "Connect", or "What can people come to you for?" is still to be asked.
   * One thing at a time: the part shows the next time they come to the tab.
   */
  busy: boolean;
  path: string;
};

/** The part to start on this tab, as soon as its target is drawn; null: none. */
export function hintFor(s: HintInput): HintId | null {
  if (!s.onboarded || !s.localRead || s.profileFetch !== 'idle' || s.running || s.busy) return null;
  return s.left.find((id) => HINTS[id][0].path === s.path) ?? null;
}

/** Tell the server the tour was begun? It is on this device, and the server does not know yet. */
export function needsServerMark(userId: string | undefined, tourDoneAt: string | null | undefined, here: Seen): boolean {
  return tourDoneAt === null && userId !== undefined && here?.userId === userId && (here?.seen.length ?? 0) > 0;
}
