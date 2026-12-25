// One chat's thread: which bubbles, days and runs it draws, what is said about a change, and the
// menu of one message. Pure.
import type { ApiErrorCode, ChatDetail, ChatMember, ConversationKind, MemberRole, Message } from '@/lib/api.types';
import { clockLabel } from '@/lib/clock';
import { errorText, NOT_SENT_LINE } from '@/lib/errors';
import { calendarDaysAgo, joinNames, MINUTE, possessive, shortDate } from '@/lib/format';
import { linkHost, linksIn } from '@/lib/textLinks';

import type { BubblePosition } from '@/components/Bubble';
import { chatDay, startsDay } from '@/components/calendar';

import { chatCopy, memberHref, orderedOthers, viewProfileLabel } from './model';

/** "12:41 PM", or "Nov 20" on an older day. */
function readStamp(readAt: string, now: Date): string {
  const days = calendarDaysAgo(readAt, now);
  return days <= 0 ? clockLabel(readAt) : days === 1 ? 'yesterday' : shortDate(readAt, now);
}

/**
 * The read line under my newest sent message (Bubble README, frames 13 and 26):
 * - direct: "Read 12:41 PM" once the other person's read_at is at or after the message, else "Sent".
 * - group: "Read 12:41 PM" once everyone still in the chat has read it (the time the last of
 *   them did); "Read by Priya" / "Read by Sam and Priya" while only some have; else "Sent".
 * Members who left before the message was sent do not count.
 */
export function readReceipt(
  kind: ConversationKind,
  message: Pick<Message, 'created_at'>,
  members: readonly Pick<ChatMember, 'first_name' | 'read_at' | 'left_at'>[],
  now: Date = new Date(),
): string {
  const at = new Date(message.created_at).getTime();
  const present = members.filter((m) => !m.left_at || new Date(m.left_at).getTime() > at);
  const readers = present.filter((m) => m.read_at && new Date(m.read_at).getTime() >= at);
  if (readers.length === 0) return 'Sent';
  if (kind === 'direct' || readers.length === present.length) {
    const last = readers.reduce((a, b) => (new Date(a.read_at!).getTime() >= new Date(b.read_at!).getTime() ? a : b));
    return `Read ${readStamp(last.read_at!, now)}`;
  }
  return `Read by ${joinNames(orderedNames(readers))}`;
}

function orderedNames(members: readonly { first_name: string }[]): string[] {
  return members.map((m) => m.first_name).sort((a, b) => a.localeCompare(b));
}

/** A message I sent that the server has not stored yet (queued or failed). */
export type LocalMessage = {
  clientId: string;
  body: string;
  sentAt: string;
  status: 'pending' | 'failed';
  /** Why it failed. */
  code?: ApiErrorCode | null;
};

/** What stands under a message that did not go. */
export type NotSent = {
  /** What happened. */
  line: string;
  /** What can help: the same words again, other words, or nothing. It can always be discarded. */
  fix: 'again' | 'edit' | null;
};

/**
 * A refused message is about me alone in two cases: the server's word filter, and a suspended
 * account (src/lib/errors.ts). Everything else reads the same, so a block reads like a bad line.
 */
export function notSent(code: ApiErrorCode | null | undefined): NotSent {
  const fix = code === 'text_not_allowed' ? 'edit' : code === 'account_suspended' ? null : 'again';
  return { line: code ? errorText({ code }, 'message') : NOT_SENT_LINE, fix };
}

export type BubbleItemVM = {
  type: 'bubble';
  key: string;
  /** The server's id, for a report. Null until the server has the message. */
  messageId: number | null;
  /** Who wrote it: a member's id, or null for me. */
  authorId: string | null;
  /** "You", or their first name, in every chat, drawn or not. */
  author: string;
  /** An opening line of an introduction: whom it was written for ("you", "Priya"), where that is known. */
  to?: string;
  /** When it was sent: the server's time, or mine while it waits. */
  sentAt: string;
  /** <Bubble kind>: mine; theirs (direct chat); intro (the introducer's note); card (others in a group). */
  kind: 'mine' | 'theirs' | 'intro' | 'card';
  text: string;
  /** Group chats, above the bubble: "Sam", "Sam to Priya" on an opening line, "To Priya" on one of mine. */
  senderName?: string;
  /** The intro bubble only: the introducer's face next to the name. */
  senderFace?: number;
  /** Group chats (F14): where the sender line leads (memberHref), when it leads anywhere. */
  senderHref?: string;
  /** With senderHref: "View Sam's profile". */
  senderLabel?: string;
  /** Queued or sending: draw it normally (it is on its way). */
  pending: boolean;
  /** Outlined in `danger`, with `notSent` under it. */
  failed: boolean;
  notSent: NotSent | null;
  /** <ReadReceipt text>, under my newest message only: "Sending", "Sent", "Read 12:41 PM". Else null. */
  receipt: string | null;
  /** A failed bubble's key for retry(), edit() and discard(). */
  retryKey: string | null;
};

export type SystemItemVM = { type: 'system'; key: string; text: string; sentAt: string };

export type ChatItemVM = BubbleItemVM | SystemItemVM;

const ME = 'You';
/** Whom an opening line was written for, when that is me. */
const YOU = 'you';
/** decided: a writer who is not among the members any more. */
const SOMEONE = 'Someone';
const storedKey = (id: number) => `m:${id}`;
/** The server's id behind a key: 12 for "m:12" and for "m:12:ask". 0 for a message of mine on its way. */
const storedId = (key: string) => (key.startsWith('m:') ? parseInt(key.slice(2), 10) : 0);

/**
 * "I can help" opens a direct chat with the ask in it, in the asker's name. Neither of them wrote it
 * there, so a line above it says where it comes from. `mine`: I am the one who asked.
 */
export function askLine(mine: boolean, name: string): string {
  return mine ? `You asked this, and ${name} can help.` : `${name} asked this, and you can help.`;
}

/**
 * Whom the introducer wrote each opening line for, by message id. Two lines: the first is for the
 * one who comes first in the introduction (who asked, or was picked first), the second for the
 * other. Nothing for somebody who has deleted their account.
 *
 * One line alone answers an ask, and is for the person who was asked to help (`asked`), or it said
 * the same to both. Without knowing which, only its reader is sure: it was for them either way.
 * `whole`: every message of the chat is here, so one line is all there is.
 */
export function openingReaders(input: {
  /** Newest first. */
  messages: readonly Pick<Message, 'id' | 'kind'>[];
  detail: Pick<ChatDetail, 'kind' | 'me' | 'members'>;
  whole: boolean;
  asked: boolean;
}): ReadonlyMap<number, string> {
  const { detail, messages, whole, asked } = input;
  const readers = new Map<number, string>();
  if (detail.kind !== 'intro') return readers;
  const nameOf = (role: MemberRole) => (detail.me.role === role ? YOU : detail.members.find((m) => m.role === role)?.first_name);
  const put = (line: { id: number } | undefined, name: string | undefined) => line && name && readers.set(line.id, name);
  const [second, first] = messages.filter((m) => m.kind === 'intro');
  if (first || (whole && (asked || detail.me.role === 'target'))) put(second, nameOf('target'));
  put(first, nameOf('requester'));
  return readers;
}

/**
 * The thread, newest first (render with an inverted FlatList): my queued and failed
 * messages (newest), then the server's messages. A queued message the server already has
 * (same client_id) is shown once, as the server's.
 *
 * `introducer`: I introduced the others. `readers`: openingReaders. `online`: a message of mine on
 * its way can leave now.
 */
export function threadItems(args: {
  kind: ConversationKind;
  messages: readonly Message[];
  local: readonly LocalMessage[];
  myId: string | undefined;
  members: readonly ChatMember[];
  introducer?: boolean;
  readers?: ReadonlyMap<number, string>;
  online?: boolean;
  now?: Date;
}): ChatItemVM[] {
  const { kind, messages, myId, members } = args;
  const now = args.now ?? new Date();
  const stored = new Set(messages.map((m) => m.client_id).filter(Boolean));
  const local = args.local
    .filter((l) => !stored.has(l.clientId))
    .sort((a, b) => (a.sentAt < b.sentAt ? 1 : -1));
  const byId = new Map(members.map((m) => [m.id, m]));

  const items: ChatItemVM[] = local.map((l) => ({
    type: 'bubble',
    key: `local:${l.clientId}`,
    messageId: null,
    authorId: null,
    author: ME,
    sentAt: l.sentAt,
    kind: 'mine',
    text: l.body,
    pending: l.status === 'pending',
    failed: l.status === 'failed',
    notSent: l.status === 'failed' ? notSent(l.code) : null,
    receipt: null,
    retryKey: l.status === 'failed' ? l.clientId : null,
  }));

  const sorted = [...messages].sort((a, b) => b.id - a.id);
  for (const m of sorted) {
    if (m.kind === 'system') {
      items.push({ type: 'system', key: storedKey(m.id), text: systemText(m.body, Boolean(args.introducer)), sentAt: m.created_at });
      continue;
    }
    const sender = m.sender_id ? byId.get(m.sender_id) : undefined;
    const mine = Boolean(myId) && m.sender_id === myId;
    // Others' sender lines in a group chat open their profile (F14).
    const href = !mine && kind === 'intro' && sender ? memberHref(sender) : null;
    const link = href && sender ? { senderHref: href, senderLabel: viewProfileLabel(sender.first_name) } : {};
    const named = !mine && kind === 'intro';
    const note = m.kind === 'intro' && named;
    const to = args.readers?.get(m.id);
    items.push({
      type: 'bubble',
      key: storedKey(m.id),
      messageId: m.id,
      authorId: mine ? null : m.sender_id,
      author: mine ? ME : (sender?.first_name ?? SOMEONE),
      ...(to ? { to } : null),
      sentAt: m.created_at,
      kind: mine ? 'mine' : note ? 'intro' : named ? 'card' : 'theirs',
      text: m.body,
      senderName: mine ? to && `To ${to}` : named && sender ? withReader(sender.first_name, to) : undefined,
      senderFace: note ? sender?.avatar : undefined,
      ...link,
      pending: false,
      failed: false,
      notSent: null,
      receipt: null,
      retryKey: null,
    });
    if (m.kind === 'intro' && kind === 'direct') {
      const name = members[0]?.first_name ?? SOMEONE;
      items.push({ type: 'system', key: `${storedKey(m.id)}:ask`, text: askLine(mine, name), sentAt: m.created_at });
    }
  }

  // The read line goes under my newest message, only if nothing follows it (frames 13 and 26 draw
  // it; 33 and 42, where a reply or a system line follows, do not). One line stands there from the
  // moment I send, so the thread does not move when the message arrives. None under an ask: I did
  // not write it here.
  const newest = items[0];
  if (newest?.type === 'bubble' && newest.kind === 'mine') {
    if (newest.pending) newest.receipt = args.online === false ? chatCopy.thread.waiting : chatCopy.thread.sending;
    const message = sorted.find((m) => m.id === newest.messageId);
    if (message && !(message.kind === 'intro' && kind === 'direct')) newest.receipt = readReceipt(kind, message, members, now);
  }
  return items;
}

const withReader = (writer: string, to: string | undefined) => (to ? `${writer} to ${to}` : writer);

/** The server writes "Sam introduced you. ..." for everybody, and Sam reads it too. */
export function systemText(body: string, introducer: boolean): string {
  return introducer ? body.replace(/^.+? introduced you\. /, 'You introduced them. ') : body;
}

/** One item as the thread draws it. */
export type ThreadRowVM = {
  item: ChatItemVM;
  /** The day that starts with this item (<DateDivider> above it), else null. */
  day: string | null;
  /** Where a bubble sits in a run of one person's messages. The first one carries the name. */
  position: BubblePosition;
};

/** Messages of one person this close together are one run: one name, joined bubbles. */
const RUN_GAP_MS = 10 * MINUTE;

function sameRun(older: ChatItemVM | undefined, newer: ChatItemVM | undefined): boolean {
  if (older?.type !== 'bubble' || newer?.type !== 'bubble') return false;
  return (
    older.authorId === newer.authorId &&
    // An opening line is a note of its own, and a message that failed has its own line under it.
    older.kind === newer.kind &&
    newer.kind !== 'intro' &&
    !older.to &&
    !newer.to &&
    !older.failed &&
    !newer.failed &&
    calendarDaysAgo(older.sentAt, newer.sentAt) === 0 &&
    new Date(newer.sentAt).getTime() - new Date(older.sentAt).getTime() < RUN_GAP_MS
  );
}

/** Days and runs for a thread, newest first in and out. */
export function threadRows(items: readonly ChatItemVM[], now: Date = new Date()): ThreadRowVM[] {
  return items.map((item, i) => {
    const older = items[i + 1];
    const joinsOlder = sameRun(older, item);
    const joinsNewer = sameRun(item, items[i - 1]);
    return {
      item,
      day: startsDay(item.sentAt, older?.sentAt ?? null) ? chatDay(item.sentAt, now) : null,
      position: joinsOlder ? (joinsNewer ? 'middle' : 'last') : joinsNewer ? 'first' : 'single',
    };
  });
}

/**
 * threadRows for one open thread: a row that did not change is the same object as last time, so one
 * new message draws itself and the one before it, not the whole thread (ThreadMessage is a memo).
 */
export function steadyRows(): typeof threadRows {
  let before = new Map<string, ThreadRowVM>();
  return (items, now) => {
    const rows = threadRows(items, now).map((row) => {
      const was = before.get(row.item.key);
      return was && was.day === row.day && was.position === row.position && sameItem(was.item, row.item) ? was : row;
    });
    before = new Map(rows.map((row) => [row.item.key, row]));
    return rows;
  };
}

/** Field by field. `notSent` is the one field that is an object, and there are few of them. */
function sameItem(a: ChatItemVM, b: ChatItemVM): boolean {
  const fields = Object.keys(b) as (keyof ChatItemVM)[];
  return fields.length === Object.keys(a).length && fields.every((k) => a[k] === b[k] || (typeof b[k] === 'object' && JSON.stringify(a[k]) === JSON.stringify(b[k])));
}

/** Who wrote it, for whom and how it is doing, said before the text: "Sam", "Sam to you", "You, not sent". */
export function spokenAuthor(item: Pick<BubbleItemVM, 'author' | 'to' | 'pending' | 'failed'>): string {
  if (item.failed) return `${item.author}, not sent`;
  return item.pending ? `${item.author}, sending` : withReader(item.author, item.to);
}

/** More than this many at once (back online, back in the app) are counted, not read out. */
const MAX_SPOKEN = 3;

/** The newest message of somebody else that the server has, by id; 0 without one. */
export function newestFromOthers(items: readonly ChatItemVM[]): number {
  return items.reduce((newest, i) => (i.type === 'bubble' && i.authorId !== null ? Math.max(newest, i.messageId ?? 0) : newest), 0);
}

/**
 * The newest message that a look at this chat marks as read, by id: somebody else's, or an ask of
 * mine that "I can help" brought here. That one stands in my name, and it is news to me all the same.
 * `messages`: newest first.
 */
export function newestToRead(messages: readonly Pick<Message, 'id' | 'kind' | 'sender_id'>[], myId: string | undefined): number | undefined {
  return messages.find((m) => m.sender_id && (m.sender_id !== myId || m.kind === 'intro'))?.id;
}

const newestStored = (items: readonly ChatItemVM[]) => items.reduce((newest, item) => Math.max(newest, storedId(item.key)), 0);

/**
 * What a screen reader says when an open thread changes: what others wrote ("Sam: On my way."),
 * a system line, and a message of mine that failed. Null when there is nothing to say: my own
 * messages, a read line, older messages that were loaded.
 */
export function threadNews(before: readonly ChatItemVM[], now: readonly ChatItemVM[]): string | null {
  const seen = newestStored(before);
  const fresh = now
    .filter((item) => storedId(item.key) > seen && (item.type === 'system' || item.authorId !== null))
    .reverse()
    .map((item) => (item.type === 'system' ? item.text : `${spokenAuthor(item)}: ${item.text}`));
  const lines = fresh.length > MAX_SPOKEN ? [`${fresh.length} new messages.`, fresh[fresh.length - 1]] : fresh;
  const failedBefore = new Set(before.filter((item) => item.type === 'bubble' && item.failed).map((item) => item.key));
  if (now.some((item) => item.type === 'bubble' && item.failed && !failedBefore.has(item.key))) lines.push(chatCopy.thread.notSent);
  return lines.length > 0 ? lines.join('\n') : null;
}

export type MessageMenuVM = {
  /** "Message from Sam", "Your message". */
  title: string;
  /** "Today, 12:41 PM"; "Not sent" or "Sending" while the server does not have it. */
  when: string;
  text: string;
  /** Each address in it, with its site as the second line. */
  links: { url: string; host: string }[];
  /** Group chats: "View Sam's profile". */
  profile: { label: string; href: string } | null;
  /** The id to report: somebody else's message only. */
  reportId: number | null;
};

/** The menu of one message: long press, its "..." button, or a screen reader's double tap. */
export function messageMenu(item: BubbleItemVM, now: Date = new Date()): MessageMenuVM {
  const mine = item.authorId === null;
  return {
    title: mine ? 'Your message' : `Message from ${item.author}`,
    when: item.failed ? 'Not sent' : item.pending ? 'Sending' : `${chatDay(item.sentAt, now)}, ${clockLabel(item.sentAt)}`,
    text: item.text,
    links: linksIn(item.text).map((url) => ({ url, host: linkHost(url) })),
    profile: item.senderHref && item.senderLabel ? { label: item.senderLabel, href: item.senderHref } : null,
    reportId: mine ? null : item.messageId,
  };
}

/** The "..." button beside a message. */
export function messageMenuLabel(item: Pick<BubbleItemVM, 'author' | 'authorId'>): string {
  return `Options for ${item.authorId === null ? 'your' : possessive(item.author)} message`;
}

/** Who is typing, as TypingDots wants it ("Sam is typing" is built by the component). */
export function typingName(typingIds: readonly string[], members: readonly ChatMember[]): string | null {
  for (const m of orderedOthers(members)) if (typingIds.includes(m.id)) return m.first_name;
  return null;
}
