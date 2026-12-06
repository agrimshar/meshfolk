// Inbox: copy and pure view models for Requests, Past requests and the answer popups.
//
// Coded against the request shape without done_at: a request reads `closed` to everyone the
// moment it closes, and both lists come back sorted by asked_at (requester, mutual) or
// vouched_at (target), newest first. The sectioning below sorts again by the same key so it
// never depends on the server's order.
import type { ChatListItem, InboxRequest, RequestStatus, VouchCandidate } from '@/lib/api.types';
import { OFFLINE_BANNER } from '@/lib/errors';
import { monthKey, monthLabel, possessive, relativeDay, relativeTime, shortDate } from '@/lib/format';
import { routes } from '@/lib/routes';
import { formatTag } from '@/lib/tags';

/** A request as both lists return it. (done_at is going away; nothing here reads it.) */
export type Req = Omit<InboxRequest, 'done_at'>;

export type Segment = 'requests' | 'chats';

export const inboxCopy = {
  title: 'Inbox',
  segmentsLabel: 'Inbox',
  requests: 'Requests',
  chats: 'Chats',
  /** The dot's accessible label on a segment. */
  newLabel: 'New',
  needsAnswer: 'Needs an answer',
  yourRequests: 'Your requests',
  pastRequests: 'Past requests',
  mutualMeta: 'Only you see who you might pick',
  vouch: 'Vouch',
  pass: 'Pass',
  accept: 'Accept',
  ignore: 'Ignore',
  emptyRequests: { title: 'Nothing here yet', body: 'Requests for intros land here. Check back later.' },
  emptyChats: { title: 'No chats yet', body: 'When an intro is accepted, a group chat opens here.' },
  offline: OFFLINE_BANNER,
  /** Not drawn: the mutual has nobody eligible to introduce. Decided here. */
  noCandidates: 'Nobody you met fits this yet.',
  past: {
    title: 'Past requests',
    caption: 'Requests leave Inbox 7 days after they close. Nothing here can be answered.',
    back: 'Back to Inbox',
    /** Not drawn: decided here. */
    empty: 'Nothing here yet.',
  },
} as const;

/** The time a request is sorted and dated by: when it was asked, or (target) vouched. */
export function requestTime(r: Pick<Req, 'role' | 'asked_at' | 'vouched_at'>): string {
  return (r.role === 'target' ? (r.vouched_at ?? r.asked_at) : (r.asked_at ?? r.vouched_at)) ?? new Date(0).toISOString();
}

export function sortNewest<T extends Pick<Req, 'role' | 'asked_at' | 'vouched_at'>>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => (requestTime(a) < requestTime(b) ? 1 : requestTime(a) > requestTime(b) ? -1 : 0));
}

/** "Fundraising. Today" (first tag and the day it was asked); just the day with no tags. */
export function topicLine(tags: readonly string[], at: string, now: Date): string {
  const day = relativeDay(at, now);
  return tags[0] ? `${formatTag(tags[0])}. ${day}` : day;
}

/** An answer queued or in flight, by request id (from the offline queue). */
export type PendingAnswer = 'vouch' | 'pass' | 'accept' | 'ignore';

export type Person3 = { id: string; firstName: string; face: number };

const person = (p: { id: string; first_name: string; avatar: number }): Person3 => ({
  id: p.id,
  firstName: p.first_name,
  face: p.avatar,
});

/** The full card for the target (24): spread into <RequestCard role="target">. */
export type TargetCardVM = {
  role: 'target';
  id: string;
  mutual: Person3;
  requester: { firstName: string };
  ask: string;
  note: string;
  sentAgo: string;
  pending: 'accept' | null;
  /** For screen readers: the card's title as drawn. */
  title: string;
};

/** The full card for the mutual (22): spread into <RequestCard role="mutual"> with `candidates`. */
export type MutualCardVM = {
  role: 'mutual';
  id: string;
  requester: Person3;
  ask: string;
  title: string;
  meta: string;
};

export type CardVM = TargetCardVM | MutualCardVM;

/** A request that needs an answer, folded into one row (30): tap to open it as the full card. */
export type CompactRowVM = {
  id: string;
  face: number;
  title: string;
  subtitle: string;
  accessibilityLabel: string;
};

/** One of my own requests (21, 28, 30): "You asked Sam" / "Fundraising. Today" / pill. */
export type MyRequestRowVM = {
  id: string;
  face: number;
  title: string;
  subtitle: string;
  status: 'waiting' | 'accepted' | 'closed';
  accessibilityLabel: string;
  /** Accepted and I am still in it: tapping opens the group chat. */
  href: string | null;
};

const statusWord: Record<'waiting' | 'accepted' | 'closed', string> = {
  waiting: 'Waiting',
  accepted: 'Accepted',
  closed: 'Closed',
};

function pillStatus(status: RequestStatus): 'waiting' | 'accepted' | 'closed' {
  return status === 'accepted' ? 'accepted' : status === 'closed' ? 'closed' : 'waiting';
}

export function cardVM(r: Req, pending: PendingAnswer | undefined, now: Date): CardVM {
  if (r.role === 'target') {
    const mutual = person(r.mutual);
    return {
      role: 'target',
      id: r.id,
      mutual,
      requester: { firstName: r.requester.first_name },
      ask: r.message,
      note: r.vouch_note ?? '',
      sentAgo: relativeTime(requestTime(r), now),
      pending: pending === 'accept' ? 'accept' : null,
      title: `${mutual.firstName} vouches for ${r.requester.first_name}`,
    };
  }
  return {
    role: 'mutual',
    id: r.id,
    requester: person(r.requester),
    ask: r.message,
    title: `${r.requester.first_name} asks for an introduction`,
    meta: inboxCopy.mutualMeta,
  };
}

export function compactRow(r: Req, now: Date): CompactRowVM {
  const when = relativeTime(requestTime(r), now);
  const title =
    r.role === 'target'
      ? `${r.mutual.first_name} vouches for ${r.requester.first_name}`
      : `${r.requester.first_name} asks for an intro`;
  return {
    id: r.id,
    face: r.role === 'target' ? r.mutual.avatar : r.requester.avatar,
    title,
    subtitle: when,
    accessibilityLabel: `${title}, ${when}`,
  };
}

export function myRequestRow(r: Req, now: Date): MyRequestRowVM {
  const status = pillStatus(r.status);
  const title = `You asked ${r.mutual.first_name}`;
  const subtitle = topicLine(r.tags, requestTime(r), now);
  return {
    id: r.id,
    face: r.mutual.avatar,
    title,
    subtitle,
    status,
    accessibilityLabel: `${title}. ${subtitle}. ${statusWord[status]}`,
    href: status === 'accepted' && r.conversation_id ? routes.chat(r.conversation_id) : null,
  };
}

export type RequestSections = {
  needsAnswer: { card: CardVM; rows: CompactRowVM[] } | null;
  mine: MyRequestRowVM[];
  /** Requests I already answered (as mutual or target): they live in Past requests. */
  handled: Req[];
  empty: boolean;
};

/**
 * The Requests segment (RequestCard README, frames 21 to 30):
 * 1. Needs an answer: the newest is a full card, or the one the person tapped open
 *    (`expandedId`); the rest are compact rows in one card under it.
 * 2. Your requests: every request I asked, newest first, with Waiting, Accepted or Closed.
 * Requests I answered as mutual or target leave the Inbox at once (frame 25 -> 29: after
 * Ignore the Inbox is empty) and show in Past requests. A queued Vouch, Pass or Ignore takes
 * the request out of "Needs an answer" at once; a queued Accept keeps the card with a
 * spinner on Accept until it is sent.
 */
export function sectionRequests(
  list: readonly Req[],
  options: { pending?: ReadonlyMap<string, PendingAnswer>; expandedId?: string | null; now: Date },
): RequestSections {
  const pending = options.pending ?? new Map<string, PendingAnswer>();
  const sorted = sortNewest(list);
  const needs = sorted.filter((r) => {
    if (r.status !== 'needs_answer') return false;
    const p = pending.get(r.id);
    return !p || p === 'accept';
  });
  const mine = sorted.filter((r) => r.role === 'requester').map((r) => myRequestRow(r, options.now));
  const handled = sorted.filter((r) => r.role !== 'requester' && r.status !== 'needs_answer');

  let needsAnswer: RequestSections['needsAnswer'] = null;
  if (needs.length > 0) {
    const open = needs.find((r) => r.id === options.expandedId) ?? needs[0];
    needsAnswer = {
      card: cardVM(open, pending.get(open.id), options.now),
      rows: needs.filter((r) => r !== open).map((r) => compactRow(r, options.now)),
    };
  }
  return { needsAnswer, mine, handled, empty: !needsAnswer && mine.length === 0 };
}

/** Candidate rows inside the mutual's card: spread into RequestCard's `candidates`. */
export function candidateRows(candidates: readonly VouchCandidate[]): (Person3 & { tags: string[] })[] {
  return candidates.map((c) => ({ ...person(c), tags: [...c.tags] }));
}

/** The dots: on a segment that has something new (never a count), and on the Inbox tab. */
export function inboxDots(
  requests: readonly Req[] | undefined,
  chats: readonly Pick<ChatListItem, 'unread' | 'muted'>[] | undefined,
  pending: ReadonlyMap<string, PendingAnswer> = new Map(),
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

function sameOr(prev: SegmentChoice | null, next: SegmentChoice): SegmentChoice {
  return prev && prev.visit === next.visit && prev.segment === next.segment && prev.by === next.by ? prev : next;
}

/**
 * An open answer popup (Vouch, Pass, Ignore) and its request. While the request still needs
 * my answer the popup stays. Once it does not, the popup closes, and "This request has
 * closed." is said only if it went away without my answer from this popup (answered on
 * another device, closed by someone else, expired). My own answer never raises it, however
 * the refetch falls against the popup's exit, and also when the answer was queued offline
 * and sent later.
 */
export function answerPopupStep(input: {
  loaded: boolean;
  status: RequestStatus | null;
  answeredHere: boolean;
}): 'stay' | 'close' | 'closeAndTell' {
  if (!input.loaded || input.status === 'needs_answer') return 'stay';
  return input.answeredHere ? 'close' : 'closeAndTell';
}

/** One row of Past requests (46). */
export type PastRowVM = {
  id: string;
  face: number;
  title: string;
  subtitle: string;
  status: 'waiting' | 'accepted' | 'closed';
  accessibilityLabel: string;
  href: string | null;
};

export function pastRow(r: Req, now: Date): PastRowVM {
  const date = shortDate(requestTime(r), now);
  const status = pillStatus(r.status);
  let face: number;
  let title: string;
  let subtitle: string;
  if (r.role === 'requester') {
    face = r.mutual.avatar;
    title = `You asked ${r.mutual.first_name}`;
    subtitle = r.tags[0] ? `${formatTag(r.tags[0])}. ${date}` : date;
  } else if (r.role === 'mutual') {
    face = r.requester.avatar;
    if (r.outcome === 'vouched') {
      title = `You vouched for ${r.requester.first_name}`;
      subtitle = r.target ? `To ${r.target.first_name}. ${date}` : date;
    } else {
      title = `${r.requester.first_name} asked for an intro`;
      subtitle = r.outcome === 'passed' ? `You passed. ${date}` : date;
    }
  } else {
    face = r.mutual.avatar;
    title = `${r.mutual.first_name} vouched for ${r.requester.first_name}`;
    subtitle =
      r.status === 'accepted' ? `You accepted. ${date}` : r.outcome === 'ignored' ? `You ignored. ${date}` : date;
  }
  return {
    id: r.id,
    face,
    title,
    subtitle,
    status,
    accessibilityLabel: `${title}. ${subtitle}. ${statusWord[status]}`,
    href: status === 'accepted' && r.conversation_id ? routes.chat(r.conversation_id) : null,
  };
}

export type PastSection = { key: string; label: string; rows: PastRowVM[] };

/**
 * Past requests grouped by month, newest first. The list is the server's past requests plus
 * the ones I already answered that are still in the Inbox window (`handled`), once each.
 */
export function pastSections(past: readonly Req[], handled: readonly Req[], now: Date): PastSection[] {
  const seen = new Set<string>();
  const all: Req[] = [];
  for (const r of [...past, ...handled]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    all.push(r);
  }
  const sections: PastSection[] = [];
  for (const r of sortNewest(all)) {
    const at = requestTime(r);
    const key = monthKey(at);
    let section = sections.find((s) => s.key === key);
    if (!section) {
      section = { key, label: monthLabel(at, now), rows: [] };
      sections.push(section);
    }
    section.rows.push(pastRow(r, now));
  }
  return sections;
}

/** Vouch: confirm (23). */
export function vouchConfirmCopy(requester: string, target: string) {
  return {
    title: `Vouch for ${requester} to ${target}?`,
    body: `${target} will see your name, the ask and your note. This cannot be undone.`,
    fieldLabel: `Your note to ${target}, drafted for you. Edit or clear it.`,
    confirm: `Vouch for ${requester}`,
    cancel: 'Not yet',
  };
}

/** The vouch note when AI is unavailable: true for any met contact, and editable. */
export function fallbackVouchNote(requester: string, target: string): string {
  return `${target}, meet ${requester}. We met in person, and I think you two should talk.`;
}

/** Ignore: confirm (25). */
export function ignoreConfirmCopy(requester: string, mutual: string) {
  return {
    title: 'Ignore this introduction?',
    body: `${requester} and ${mutual} will only see that the request closed. This cannot be undone.`,
    confirm: 'Ignore',
    cancel: 'Keep it',
  };
}

/** Pass: confirm. Not drawn: built like Ignore (the handoff asks for a confirm). */
export function passConfirmCopy(requester: string) {
  return {
    title: `Pass on ${possessive(requester)} request?`,
    body: `${requester} will only see that the request closed. This cannot be undone.`,
    confirm: 'Pass',
    // ConfirmPopup contract: "Not yet" for Vouch and Pass, "Keep it" for Ignore.
    cancel: 'Not yet',
  };
}
