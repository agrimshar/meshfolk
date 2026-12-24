// Inbox: copy and pure view models for the Requests segment, its dots and the segment it opens on.
//
// The three groups of Requests: what needs my answer, what I asked, whom I introduced. What is
// over lives in Past requests (pastModel.ts); picking people to introduce is in pickModel.ts.
//
// The server sorts: get_inbox() puts what needs my answer first (what closes first, first), then
// waiting, accepted, closed, newest activity first in each. Nothing here sorts strings.
import type { ChatListItem, InboxRequest, RequestStatus } from '@/lib/api.types';
import { OFFLINE_BANNER } from '@/lib/errors';
import { joinNames } from '@/lib/format';
import { routes } from '@/lib/routes';

import { answerByLine, closesLine, closesOn } from './when';

/** A request as both lists return it. */
export type Req = InboxRequest;

export type Segment = 'requests' | 'chats';

export const inboxCopy = {
  title: 'Inbox',
  segmentsLabel: 'Inbox',
  requests: 'Requests',
  chats: 'Chats',
  /** The dot's accessible label on a segment. */
  newLabel: 'New',
  needsAnswer: 'Needs an answer',
  asked: 'You asked',
  introduced: 'You introduced',
  pastRequests: 'Past requests',
  introduce: 'Introduce someone',
  help: 'I can help',
  pass: 'Pass',
  notNow: 'Not now',
  addAnother: 'Add someone else',
  askElse: 'Ask someone else',
  keepLooking: 'Keep looking',
  /** Nothing in Requests: with somebody to ask, and with nobody met yet. */
  empty: {
    some: { title: 'Nothing here yet', body: 'When you ask someone for help, or someone asks you, it shows up here.', action: 'Ask someone' },
    none: { title: 'Nothing here yet', body: 'Meet someone in person. Then you can ask each other for help.', action: 'Show my code' },
  },
  /** No chats: with people I met to write to, and with nobody met yet. */
  emptyChats: {
    title: 'No chats yet',
    some: "Say hello to someone you've met. When an intro is accepted, its chat opens here.",
    none: 'Meet someone in person. Then you can write to each other here.',
    action: 'Show my code',
    hello: 'Say hello',
  },
  offline: OFFLINE_BANNER,
  /** In place of the buttons, once the answer waits for the network. */
  queued: {
    accept: "You said yes. It sends when you're back online.",
    help: "You said you can help. It sends when you're back online.",
  },
  /** Under an introduction that waits for the network. */
  queuedVouch: "Sends when you're back online",
} as const;

/** The time a request shows (and the server sorts Past requests by): when it was asked, or (target) introduced. */
export function requestTime(r: Pick<Req, 'role' | 'asked_at' | 'vouched_at'>): string {
  return (r.role === 'target' ? (r.vouched_at ?? r.asked_at) : (r.asked_at ?? r.vouched_at)) ?? new Date(0).toISOString();
}

/**
 * Newest first by the shown time, compared as numbers (never as strings: the server's
 * timestamps vary in their fraction digits). Stable: ties keep the order given.
 */
export function newestFirst<T extends Pick<Req, 'role' | 'asked_at' | 'vouched_at'>>(list: readonly T[]): T[] {
  return list
    .map((r, i) => ({ r, i, t: Date.parse(requestTime(r)) || 0 }))
    .sort((a, b) => b.t - a.t || a.i - b.i)
    .map((x) => x.r);
}

/** The lead-ins of a drafted ask that say nothing about it, taken off a row's preview only. */
const LEAD_IN = /^(?:(?:could|would|can|will)\s+you\s+(?:please\s+)?(?:introduce|connect)\s+me\s+(?:to|with)\s+|i\s+am\s+looking\s+for\s+|i['\u2019]m\s+looking\s+for\s+)/iu;
/** The question a draft ends with, now and in asks sent before. */
const CLOSING =
  /\s+(?:could\s+you\s+help,\s+or\s+do\s+you\s+know\s+someone\s+who\s+can|is\s+that\s+you,\s+or\s+someone\s+you\s+know|would\s+you\s+introduce\s+me\s+to\s+someone\s+(?:you\s+know|who\s+can\s+help))\?$/iu;

/**
 * The ask as a row shows it: its first line without the greeting, a lead-in and the closing
 * question of a draft ("Hi Sam, I am looking for someone who knows fundraising. Could you help, or
 * do you know someone who can?" -> "Someone who knows fundraising."). The server keeps only the
 * message as sent, so this is the closest to the ask itself.
 */
export function askPreview(message: string, mutualName: string): string {
  const first = message.split(/\r?\n/).find((line) => line.trim().length > 0)?.trim() ?? '';
  const name = mutualName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rest = first
    .replace(new RegExp(`^(?:(?:hi|hey|hello|dear)\\s+)?${name}\\s*[,!:.\u2014-]\\s*`, 'iu'), '')
    .replace(CLOSING, '')
    .replace(LEAD_IN, '');
  // A spoken ask starts in lower case.
  const shown = rest || first;
  return shown.charAt(0).toUpperCase() + shown.slice(1);
}

/** An answer that waits for the network or is on its way. `people`: whom I introduce with it. */
export type PendingAnswer = { kind: 'vouch' | 'help' | 'pass' | 'accept' | 'ignore'; people: readonly PersonVM[] };
export type PendingAnswers = ReadonlyMap<string, PendingAnswer>;
const NOTHING_PENDING: PendingAnswers = new Map();

export type PersonVM = { id: string; firstName: string; face: number };

export const personVM = (p: { id: string; first_name: string; avatar: number }): PersonVM => ({
  id: p.id,
  firstName: p.first_name,
  face: p.avatar,
});

/** The full card (RequestCard): the words of one request that needs my answer. */
export type CardVM = {
  id: string;
  title: string;
  /** "Answer by Thursday". */
  answerBy: string | null;
  ask: string;
  /** My answer is on its way: the button spins. */
  sending: 'accept' | 'help' | null;
  /** My answer waits for the network: this line stands where the buttons were. */
  queued: string | null;
} & ({ role: 'mutual'; requester: PersonVM } | { role: 'target'; mutual: PersonVM; requester: PersonVM; note: string });

/** A request that needs an answer, folded into one row: tap to open it as the full card. */
export type CompactRowVM = {
  id: string;
  face: number;
  title: string;
  /** "Answer by Thursday". */
  line: string;
  accessibilityLabel: string;
};

/** One of my own asks. */
export type AskedRowVM = {
  id: string;
  face: number;
  /** "Sam", "Sam introduced you to Priya", "Sam can help". */
  title: string;
  /** The ask itself. */
  ask: string;
  status: 'waiting' | 'accepted' | 'closed';
  /** "Waiting. Closes Sunday.", "Closed". Null after a yes: the title says it. */
  line: string | null;
  accessibilityLabel: string;
  /** After a yes, while I am in it: the chat. */
  href: string | null;
};

/** An ask I introduced people for, while one of them can still say yes. */
export type IntroducedRowVM = {
  id: string;
  requester: PersonVM;
  /** Whom I introduced, in the order picked. */
  people: PersonVM[];
  /** "Agrim and Priya", or "Agrim to Priya and Dev": each of them meets the asker alone. */
  title: string;
  /** The asker, and somebody who can still say yes. */
  faces: readonly number[];
  ask: string;
  /** "Waiting for Priya". */
  line: string;
  /** More people can still be added. */
  canAdd: boolean;
  accessibilityLabel: string;
};

export type ShownStatus = 'waiting' | 'accepted' | 'closed';

export function shownStatus(status: RequestStatus): ShownStatus {
  return status === 'accepted' ? 'accepted' : status === 'closed' ? 'closed' : 'waiting';
}

function needsTitle(r: Req): string {
  return r.role === 'target' ? `${r.mutual.first_name} wants you to meet ${r.requester.first_name}` : `${r.requester.first_name} asks you`;
}

export function cardVM(r: Req, pending: PendingAnswer | undefined, now: Date, online = true): CardVM {
  const mine = pending?.kind === 'accept' || pending?.kind === 'help' ? pending.kind : null;
  const base = {
    id: r.id,
    title: needsTitle(r),
    answerBy: r.answer_by ? answerByLine(r.answer_by, now) : null,
    ask: r.message,
    sending: online ? mine : null,
    queued: mine && !online ? inboxCopy.queued[mine] : null,
    requester: personVM(r.requester),
  };
  return r.role === 'target'
    ? { ...base, role: 'target', mutual: personVM(r.mutual), note: r.vouch_note ?? '' }
    : { ...base, role: 'mutual' };
}

export function compactRow(r: Req, now: Date): CompactRowVM {
  const title = needsTitle(r);
  const line = r.answer_by ? answerByLine(r.answer_by, now) : askPreview(r.message, r.mutual.first_name);
  return {
    id: r.id,
    face: r.role === 'target' ? r.mutual.avatar : r.requester.avatar,
    title,
    line,
    accessibilityLabel: sentences([title, line]),
  };
}

/** How my own ask reads: whom to thank for a yes, and until when it waits. */
export function askedWords(r: Req, now: Date): Pick<AskedRowVM, 'title' | 'status' | 'line'> {
  const status = shownStatus(r.status);
  const mutual = r.mutual.first_name;
  if (status === 'accepted') {
    if (r.helped) return { title: `${mutual} can help`, status, line: null };
    return { title: r.target ? `${mutual} introduced you to ${r.target.first_name}` : mutual, status, line: null };
  }
  return { title: mutual, status, line: status === 'waiting' ? `Waiting. ${closesLine(r.closes_at, now)}` : 'Closed' };
}

export function askedRow(r: Req, now: Date): AskedRowVM {
  const words = askedWords(r, now);
  const ask = askPreview(r.message, r.mutual.first_name);
  const known = words.status === 'accepted' && (r.helped || r.target);
  return {
    id: r.id,
    face: words.status === 'accepted' && r.target ? r.target.avatar : r.mutual.avatar,
    ...words,
    ask,
    accessibilityLabel: sentences([known ? words.title : `You asked ${r.mutual.first_name}`, ask, words.line ?? '']),
    href: words.status === 'accepted' && r.conversation_id ? routes.chat(r.conversation_id) : null,
  };
}

/** `sending`: people I have just picked, whose introduction the server may not have yet. */
export function introducedRow(r: Req, sending: readonly PersonVM[], online: boolean): IntroducedRowVM {
  const there = r.targets ?? [];
  const added = sending.filter((p) => !there.some((t) => t.person.id === p.id));
  const people = [...there.map((t) => personVM(t.person)), ...added];
  const title = `${r.requester.first_name} ${people.length > 1 ? 'to' : 'and'} ${joinNames(people.map((p) => p.firstName))}`;
  const queued = added.length > 0 && !online;
  const open = [...there.filter((t) => t.status === 'waiting').map((t) => personVM(t.person)), ...added][0] ?? people[0];
  const ask = askPreview(r.message, r.mutual.first_name);
  const named = (status: ShownStatus) => there.filter((t) => t.status === status).map((t) => t.person.first_name);
  const yes = named('accepted');
  const waiting = `Waiting for ${joinNames([...named('waiting'), ...added.map((p) => p.firstName)])}`;
  const line = queued ? inboxCopy.queuedVouch : yes.length > 0 ? `${joinNames(yes)} said yes. ${waiting}.` : waiting;
  return {
    id: r.id,
    requester: personVM(r.requester),
    people,
    title,
    faces: [r.requester.avatar, open?.face ?? r.mutual.avatar],
    ask,
    line,
    // One answer per ask can wait on the phone at a time.
    canAdd: r.can_add && sending.length === 0,
    accessibilityLabel: sentences([`You introduced ${title}`, ask, line]),
  };
}

/** Somebody I introduced can still say yes, also after another one did. */
function stillWaits(r: Req): boolean {
  return r.role === 'mutual' && (r.status === 'waiting' || (r.status === 'accepted' && (r.targets ?? []).some((t) => t.status === 'waiting')));
}

/** Parts read as sentences: ". " between them, or a space after a part that ends its own sentence. */
export function sentences(parts: readonly string[]): string {
  return parts
    .filter((part) => part.length > 0)
    .reduce((acc, part) => (acc ? `${acc}${/[.?!\u2026]$/u.test(acc) ? ' ' : '. '}${part}` : part), '');
}

export type RequestSections = {
  needsAnswer: { card: CardVM; rows: CompactRowVM[] } | null;
  asked: AskedRowVM[];
  introduced: IntroducedRowVM[];
  /** Answered by me and over: they are in Past requests at once. */
  handled: Req[];
  empty: boolean;
};

/**
 * The Requests segment, in the server's order:
 * 1. Needs an answer: what closes first is a full card, or the one tapped open (`expandedId`); the
 *    rest are compact rows under it.
 * 2. You asked: every ask of mine, waiting, then a yes, then closed.
 * 3. You introduced: while somebody I picked can still say yes.
 * An answer counts the moment it is given, also while it waits for the network: a pass takes the
 * card away and an introduction moves down; a yes and "I can help" keep the card until they are
 * sent, because a chat opens then.
 */
export function sectionRequests(
  list: readonly Req[],
  options: { pending?: PendingAnswers; expandedId?: string | null; now: Date; online?: boolean },
): RequestSections {
  const { pending = NOTHING_PENDING, now, online = true } = options;
  const introducing = (r: Req) => pending.get(r.id)?.kind === 'vouch';
  const needs = list.filter((r) => {
    if (r.status !== 'needs_answer') return false;
    const kind = pending.get(r.id)?.kind;
    return kind === undefined || kind === 'accept' || kind === 'help';
  });
  const asked = list.filter((r) => r.role === 'requester').map((r) => askedRow(r, now));
  const introduced = list
    .filter((r) => stillWaits(r) || (r.role === 'mutual' && r.status === 'needs_answer' && introducing(r)))
    .map((r) => introducedRow(r, pending.get(r.id)?.people ?? [], online));
  const handled = list.filter((r) => r.role !== 'requester' && (r.status === 'accepted' || r.status === 'closed') && !stillWaits(r));

  let needsAnswer: RequestSections['needsAnswer'] = null;
  if (needs.length > 0) {
    const open = needs.find((r) => r.id === options.expandedId) ?? needs[0];
    needsAnswer = {
      card: cardVM(open, pending.get(open.id), now, online),
      rows: needs.filter((r) => r !== open).map((r) => compactRow(r, now)),
    };
  }
  return { needsAnswer, asked, introduced, handled, empty: !needsAnswer && asked.length === 0 && introduced.length === 0 };
}

/** The times after which this list reads differently. */
export function deadlines(list: readonly Req[]): (string | null)[] {
  return list.filter((r) => r.status === 'needs_answer' || r.status === 'waiting' || stillWaits(r)).flatMap((r) => [r.answer_by, r.closes_at]);
}

/** The dots: on a segment that has something new (never a count), and on the Inbox tab. */
export function inboxDots(
  requests: readonly Req[] | undefined,
  chats: readonly Pick<ChatListItem, 'unread' | 'muted'>[] | undefined,
  pending: PendingAnswers = NOTHING_PENDING,
): { requests: boolean; chats: boolean; any: boolean } {
  const r = (requests ?? []).some((x) => x.status === 'needs_answer' && !pending.has(x.id));
  const c = (chats ?? []).some((x) => x.unread && !x.muted);
  return { requests: r, chats: c, any: r || c };
}

/** Inbox opens on Requests when something needs an answer, otherwise on Chats. */
export function initialSegment(hasNeedsAnswer: boolean, requested?: string | null): Segment {
  if (requested === 'requests' || requested === 'chats') return requested;
  return hasNeedsAnswer ? 'requests' : 'chats';
}

/** The segment on show and how it was chosen (see chooseSegment). */
export type SegmentChoice = {
  /** The Inbox visit it belongs to: a new visit starts each time Inbox gains focus. */
  visit: number;
  /** null: nothing to choose from yet (the first load is running). */
  segment: Segment | null;
  /**
   * 'link': a ?segment= link of this navigation. 'press': the person pressed the control.
   * 'fresh': chosen from data fetched in this visit. These three hold for the rest of the
   * visit. 'cache': chosen from data older than the visit; chosen once more when the
   * visit's own fetch comes back.
   */
  by: 'link' | 'press' | 'fresh' | 'cache';
};

export type SegmentInput = {
  visit: number;
  /** A ?segment= link not used yet: it wins once, for that navigation only. */
  link: Segment | null;
  /** Something needs my answer, by the data on hand; null while there is no data. */
  needsAnswer: boolean | null;
  /** The load failed and there is no data: Requests, which shows the error and "Try again". */
  failed: boolean;
  /** This visit's own fetch has come back. */
  fresh: boolean;
};

/**
 * Which Inbox segment shows (handoff: "Inbox opens on Requests when something needs an
 * answer, otherwise on Chats"). Only these moments choose:
 * 1. Inbox gains focus (a new visit): chosen again from the data on hand.
 * 2. That data was older than the visit: chosen once more when the visit's own fetch comes
 *    back.
 * 3. A press on the control: wins for the rest of the visit.
 * 4. A ?segment= link: wins once, for that navigation only.
 * Between them new data never moves the person. Returns `prev` itself when nothing changes.
 */
export function chooseSegment(prev: SegmentChoice | null, input: SegmentInput): SegmentChoice | null {
  const { visit, link, needsAnswer, failed, fresh } = input;
  if (link) return sameOr(prev, { visit, segment: link, by: 'link' });
  if (prev && prev.visit === visit && prev.segment !== null && (prev.by !== 'cache' || !fresh)) return prev;
  if (needsAnswer === null) return sameOr(prev, { visit, segment: failed ? 'requests' : null, by: 'cache' });
  return sameOr(prev, { visit, segment: initialSegment(needsAnswer), by: fresh ? 'fresh' : 'cache' });
}

/**
 * Inbox gains focus: a new visit. Back from a screen opened over it (a chat, the people to pick
 * from) the person finds the segment they left; from another tab it is chosen anew.
 */
export function startVisit(prev: SegmentChoice | null, visit: number, stayed: boolean): SegmentChoice | null {
  return stayed && prev?.segment ? { visit, segment: prev.segment, by: 'press' } : prev;
}

function sameOr(prev: SegmentChoice | null, next: SegmentChoice): SegmentChoice {
  return prev && prev.visit === next.visit && prev.segment === next.segment && prev.by === next.by ? prev : next;
}

/**
 * An open answer (picking someone, I can help, Pass, Not now) and its request. It stays while the
 * request can still be answered. Then it closes, and "This request has closed." is said only if
 * the request went away by itself (answered on another phone, or over). My own answer never says
 * it, also when it waited for the network and was sent later.
 */
export function answerPopupStep(input: { loaded: boolean; open: boolean; answeredHere: boolean }): 'stay' | 'close' | 'closeAndTell' {
  if (!input.loaded || input.open) return 'stay';
  return input.answeredHere ? 'close' : 'closeAndTell';
}

/** One of my own asks, opened. */
export type RequestPopupVM = Pick<AskedRowVM, 'title' | 'status' | 'line'> & {
  mutual: PersonVM;
  /** Who said yes, after a yes to an introduction. */
  target: PersonVM | null;
  ask: string;
  href: string | null;
};

export function requestPopupVM(r: Req, now: Date): RequestPopupVM {
  const words = askedWords(r, now);
  const row = askedRow(r, now);
  return {
    ...words,
    title: words.status === 'accepted' ? words.title : `You asked ${r.mutual.first_name}`,
    mutual: personVM(r.mutual),
    target: words.status === 'accepted' && r.target ? personVM(r.target) : null,
    ask: r.message,
    href: row.href,
  };
}

export function requestPopupCopy(mutual: string) {
  return {
    stop: 'Stop waiting',
    openChat: 'Open chat',
    askElse: inboxCopy.askElse,
    keepLooking: inboxCopy.keepLooking,
    close: 'Close',
    confirmTitle: `Stop waiting for ${mutual}?`,
    confirmBody: `Your ask closes now, and ${mutual} can no longer answer it.`,
    confirm: 'Stop waiting',
    keep: 'Keep waiting',
    /** For a screen reader, once it is closed. */
    said: `Your ask to ${mutual} is closed.`,
  };
}

/** The way out of a question that has not been answered: never close to "Not now". */
const goBack = 'Go back';

/**
 * Pass, and "Not now" to an introduction: a no that nobody hears about, and that stays a no. It keeps
 * the name of the button that opened it, here and in Past requests. `said`: for a screen reader, once
 * the card is gone.
 */
export function passConfirmCopy(requester: string, closesAt: string, now: Date) {
  return {
    title: 'Pass this time?',
    body: `Nobody is told. For ${requester} it simply closes ${closesOn(closesAt, now)}. You can't change this later.`,
    confirm: inboxCopy.pass,
    cancel: goBack,
    said: 'You passed. Nobody is told.',
  };
}

export function notNowConfirmCopy(requester: string, mutual: string, closesAt: string, now: Date) {
  return {
    title: `Say not now to meeting ${requester}?`,
    body: `Nobody is told. For ${requester} and ${mutual} it simply closes ${closesOn(closesAt, now)}. You can't change this later.`,
    confirm: inboxCopy.notNow,
    cancel: goBack,
    said: 'You said not now. Nobody is told.',
  };
}

/** Somebody whose words a card shows: Report and Block for each. */
export type CardPerson = PersonVM & {
  /** What blocking does, where it is not the usual: somebody I have never met is not in my network. */
  block?: { sub: string; body: string };
};

/** The one I have not met first: their words are the reason for the menu. */
export function cardPeople(card: CardVM): CardPerson[] {
  if (card.role === 'mutual') return [card.requester];
  const { firstName: name } = card.requester;
  return [
    {
      ...card.requester,
      block: {
        sub: `This closes, and ${name} can't reach you.`,
        body: `This closes for you, and ${name} can't message you or ask you for anything. ${name} isn't told. You can unblock in Settings.`,
      },
    },
    card.mutual,
  ];
}

export const MAX_LINE = 500;

export function helpCopy(requester: string) {
  return {
    title: `Help ${requester} yourself?`,
    body: `Your chat with ${requester} opens, with the question at the top.`,
    fieldLabel: 'Say something first (optional)',
    confirm: inboxCopy.help,
    cancel: goBack,
    saved: "Saved. It sends when you're back online.",
  };
}
