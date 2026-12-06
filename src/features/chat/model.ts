// Chats: copy and pure view models for the Chats list and one chat.
import type {
  ChatDetail,
  ChatListItem,
  ChatMember,
  ConversationKind,
  MemberRole,
  Message,
  NetworkContact,
} from '@/lib/api.types';
import { NOT_SENT_LINE } from '@/lib/errors';
import { calendarDaysAgo, clockTime, countPeople, joinNames, metInPersonLine, possessive, shortDate } from '@/lib/format';
import { routes } from '@/lib/routes';

import { profileMenuCopy } from '../safety/model';

export const chatCopy = {
  composerLabel: 'Message',
  composerPlaceholder: 'Message',
  send: 'Send',
  back: 'Back',
  more: 'More',
  notSent: NOT_SENT_LINE,
  /** Group chat menu (41, 42). */
  menu: {
    title: 'Group chat',
    mute: 'Mute',
    /** Not drawn: decided here. */
    unmute: 'Unmute',
    muteSub: 'No notifications from this chat.',
    /** Not drawn: decided here. */
    unmuteSub: 'Get notifications from this chat again.',
    reportSub: 'Only the meshfolk team sees a report.',
    leave: 'Leave chat',
    leaveSub: "The others see that you left. You can't rejoin.",
    cancel: 'Cancel',
  },
  /** Leave confirm (not drawn: decided here; the handoff asks for a confirm). */
  leaveConfirm: {
    title: 'Leave this chat?',
    body: "The others see that you left. You can't rejoin.",
    confirm: 'Leave chat',
    cancel: 'Cancel',
  },
  /**
   * In place of the composer in a direct chat where I may not send (fixes F20: a both-ways
   * removal; brief 03 D15: a block, either side). Word for word from the handoff.
   */
  notConnected: "You're not connected. Scan each other's code in person to connect again.",
  /** "People in this chat" (F14; not drawn). A row's second line. */
  people: { title: 'People in this chat', met: 'Met in person' },
  /** The direct chat menu's own item (F14). */
  deleteChat: 'Delete chat',
} as const;

/** Delete chat confirm (F14), word for word from the handoff. */
export function deleteChatCopy(name: string) {
  return {
    title: 'Delete this chat?',
    body: `Messages are removed for you only. ${name} isn't told.`,
    confirm: 'Delete',
    cancel: 'Cancel',
  } as const;
}

/**
 * Where a member's face or name leads (F14): a met contact's Connection profile, an
 * introduced contact's screen (name, face and tags, never the sentence). null when we are
 * not connected now (a removal, a block, or never): nothing to open.
 */
export function memberHref(member: Pick<ChatMember, 'id' | 'kind'>): string | null {
  if (member.kind === 'met') return routes.person(member.id);
  if (member.kind === 'introduced') return routes.intro(member.id);
  return null;
}

/** "View Sam's profile": the label of anything that opens a member's profile. */
export function viewProfileLabel(name: string): string {
  return `View ${possessive(name)} profile`;
}

/** One row of "People in this chat" (F14): PersonRow with Avatar (weakTie when introduced). */
export type ChatPersonVM = {
  id: string;
  firstName: string;
  face: number;
  /** Introduced: the dashed ring of a weak tie, as in All people. */
  weakTie: boolean;
  /** "Met in person", "Introduced by Sam", or null (not connected, or the introducer is gone). */
  subtitle: string | null;
  /** memberHref; null: the row is not a button. */
  href: string | null;
  accessibilityLabel: string;
};

/** Everyone in the chat but me, in title order; members who left are not in it any more. */
export function chatPeople(members: readonly ChatMember[]): ChatPersonVM[] {
  return orderedOthers(members.filter((m) => !m.left_at)).map((m) => {
    const subtitle =
      m.kind === 'met'
        ? chatCopy.people.met
        : m.kind === 'introduced' && m.introduced_by_name
          ? `Introduced by ${m.introduced_by_name}`
          : null;
    return {
      id: m.id,
      firstName: m.first_name,
      face: m.avatar,
      weakTie: m.kind === 'introduced',
      subtitle,
      href: memberHref(m),
      accessibilityLabel: subtitle ? `${m.first_name}. ${subtitle}` : m.first_name,
    };
  });
}

const ROLE_ORDER: Record<MemberRole, number> = { requester: 0, target: 1, member: 2, introducer: 3 };

/** The other members in title order: the introduced person first, the introducer last. */
export function orderedOthers<T extends { role: MemberRole; first_name: string }>(members: readonly T[]): T[] {
  return [...members].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.first_name.localeCompare(b.first_name));
}

/** "Sam" (direct), "Priya and Sam" (group, seen by Agrim), "Agrim and Sam" (seen by Priya). */
export function chatTitle(members: readonly { role: MemberRole; first_name: string }[]): string {
  return joinNames(orderedOthers(members).map((m) => m.first_name));
}

/**
 * "Intro by Sam, 3 people" (group header and nothing else). I count among the people until I
 * leave (meLeft: then I read it as the others see it); a member who left does not count. If
 * I introduced them: "Intro by you, 3 people". If the introducer deleted their account (no
 * introducer among the members, and it is not me), only the count: "2 people" (decided).
 */
export function introSubtitle(
  myRole: MemberRole,
  members: readonly { role: MemberRole; first_name: string; left: boolean }[],
  meLeft = false,
): string {
  const introducer = myRole === 'introducer' ? 'you' : members.find((m) => m.role === 'introducer')?.first_name;
  const present = (meLeft ? 0 : 1) + members.filter((m) => !m.left).length;
  return introducer ? `Intro by ${introducer}, ${countPeople(present)}` : countPeople(present);
}

/** The Chats list's second line: "Priya: Happy to. ..." in a group, the text alone in a direct chat. */
export function previewLine(
  kind: ConversationKind,
  last: ChatListItem['last_message'],
  myId: string | undefined,
): string {
  if (!last) return '';
  if (last.kind === 'system') return last.preview;
  if (last.sender_id && last.sender_id === myId) return `You: ${last.preview}`;
  if (kind === 'intro' && last.sender_first_name) return `${last.sender_first_name}: ${last.preview}`;
  return last.preview;
}

export type ChatRowVM = {
  id: string;
  title: string;
  subtitle: string;
  /** One face (direct, PersonRow leading <Avatar>) or two (group, <AvatarStack>). */
  faces: number[];
  /** A message from someone else after I last read. Not drawn per row; it feeds the dots. */
  unread: boolean;
  muted: boolean;
  accessibilityLabel: string;
  href: string;
};

export function chatRow(item: ChatListItem, myId: string | undefined): ChatRowVM {
  const others = orderedOthers(item.members);
  const title = item.kind === 'direct' ? (others[0]?.first_name ?? '') : chatTitle(item.members);
  const subtitle = previewLine(item.kind, item.last_message, myId);
  return {
    id: item.id,
    title,
    subtitle,
    faces: others.slice(0, item.kind === 'direct' ? 1 : 2).map((m) => m.avatar),
    unread: item.unread,
    muted: item.muted,
    accessibilityLabel: subtitle ? `${title}. ${subtitle}` : title,
    href: routes.chat(item.id),
  };
}

/** Under my newest message: "Read 12:41" ("Read Nov 20" on an older day). */
function readStamp(readAt: string, now: Date): string {
  return calendarDaysAgo(readAt, now) <= 0 ? clockTime(readAt) : shortDate(readAt, now);
}

/**
 * The read line under my newest sent message (Bubble README, frames 13 and 26):
 * - direct: "Read 12:41" once the other person's read_at is at or after the message, else "Sent".
 * - group: "Read 12:41" once everyone still in the chat has read it (the time the last of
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
};

export type BubbleItemVM = {
  type: 'bubble';
  key: string;
  /** <Bubble kind>: mine; theirs (direct chat); intro (the introducer's note); card (others in a group). */
  kind: 'mine' | 'theirs' | 'intro' | 'card';
  text: string;
  /** Group chats: the sender's first name above the bubble. */
  senderName?: string;
  /** The intro bubble only: the introducer's face next to the name. */
  senderFace?: number;
  /** Group chats (F14): where the sender line leads (memberHref), when it leads anywhere. */
  senderHref?: string;
  /** With senderHref: "View Sam's profile". */
  senderLabel?: string;
  /** Queued or sending: draw it normally (it is on its way). */
  pending: boolean;
  /** Draw dimmed with <NotSentNotice onRetry={retryKey}/> under it. */
  failed: boolean;
  /** <ReadReceipt text>, under my newest sent message only; else null. */
  receipt: string | null;
  /** For failed bubbles: the client id to pass to retry(). */
  retryKey: string | null;
};

export type SystemItemVM = { type: 'system'; key: string; text: string };

export type ChatItemVM = BubbleItemVM | SystemItemVM;

/**
 * The thread, newest first (render with an inverted FlatList): my queued and failed
 * messages (newest), then the server's messages. A queued message the server already has
 * (same client_id) is shown once, as the server's.
 */
export function threadItems(args: {
  kind: ConversationKind;
  messages: readonly Message[];
  local: readonly LocalMessage[];
  myId: string | undefined;
  members: readonly ChatMember[];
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
    kind: 'mine',
    text: l.body,
    pending: l.status === 'pending',
    failed: l.status === 'failed',
    receipt: null,
    retryKey: l.status === 'failed' ? l.clientId : null,
  }));

  const sorted = [...messages].sort((a, b) => b.id - a.id);
  for (const m of sorted) {
    if (m.kind === 'system') {
      items.push({ type: 'system', key: `m:${m.id}`, text: m.body });
      continue;
    }
    const sender = m.sender_id ? byId.get(m.sender_id) : undefined;
    const mine = Boolean(myId) && m.sender_id === myId;
    // Others' sender lines in a group chat open their profile (F14).
    const href = !mine && kind === 'intro' && sender ? memberHref(sender) : null;
    const link = href && sender ? { senderHref: href, senderLabel: viewProfileLabel(sender.first_name) } : {};
    let bubble: BubbleItemVM;
    if (m.kind === 'intro') {
      bubble = {
        type: 'bubble',
        key: `m:${m.id}`,
        kind: mine ? 'mine' : 'intro',
        text: m.body,
        senderName: mine ? undefined : sender?.first_name,
        senderFace: mine ? undefined : sender?.avatar,
        ...(mine ? {} : link),
        pending: false,
        failed: false,
        receipt: null,
        retryKey: null,
      };
    } else {
      bubble = {
        type: 'bubble',
        key: `m:${m.id}`,
        kind: mine ? 'mine' : kind === 'direct' ? 'theirs' : 'card',
        text: m.body,
        senderName: !mine && kind === 'intro' ? sender?.first_name : undefined,
        ...(!mine && kind === 'intro' && sender ? link : {}),
        pending: false,
        failed: false,
        receipt: null,
        retryKey: null,
      };
    }
    items.push(bubble);
  }

  // The read line goes under my newest message, only if the server has it and nothing follows
  // it (frames 13 and 26 draw it; 33 and 42, where a reply or a system line follows, do not).
  const newest = items[0];
  const newestMine = newest?.type === 'bubble' && newest.kind === 'mine' ? newest : undefined;
  if (newestMine && !newestMine.pending && !newestMine.failed && newestMine.key.startsWith('m:')) {
    const id = Number(newestMine.key.slice(2));
    const message = sorted.find((m) => m.id === id);
    if (message) newestMine.receipt = readReceipt(kind, message, members, now);
  }
  return items;
}

/** Who is typing, as TypingDots wants it ("Sam is typing" is built by the component). */
export function typingName(typingIds: readonly string[], members: readonly ChatMember[]): string | null {
  for (const m of orderedOthers(members)) if (typingIds.includes(m.id)) return m.first_name;
  return null;
}

export type ChatHeaderVM = {
  title: string;
  /** "Intro by Sam, 3 people" (group); "Met in person, just now" (a new direct chat); else undefined. */
  subtitle: string | undefined;
  faces: number[];
};

/** The direct chat's line before the first message (frame 18). */
export function firstHelloLine(contactName: string, contact: Pick<NetworkContact, 'kind' | 'introduced_by_name'> | undefined): string {
  if (contact?.kind === 'introduced') {
    const by = contact.introduced_by_name;
    return `${by ? `${by} introduced you and ${contactName}` : `You and ${contactName} were introduced`}. Only you two can see this chat.`;
  }
  return `You and ${contactName} met in person. Only you two can see this chat.`;
}

export function chatHeader(
  detail: ChatDetail,
  options: { empty: boolean; contact?: Pick<NetworkContact, 'kind' | 'connected_at' | 'introduced_by_name'>; now?: Date },
): ChatHeaderVM {
  const others = orderedOthers(detail.members);
  if (detail.kind === 'intro') {
    return {
      title: chatTitle(detail.members),
      subtitle: introSubtitle(
        detail.me.role,
        detail.members.map((m) => ({ role: m.role, first_name: m.first_name, left: Boolean(m.left_at) })),
        Boolean(detail.me.left_at),
      ),
      faces: others.slice(0, 2).map((m) => m.avatar),
    };
  }
  let subtitle: string | undefined;
  if (options.empty && options.contact) {
    subtitle =
      options.contact.kind === 'met'
        ? metInPersonLine(options.contact.connected_at, options.now ?? new Date())
        : options.contact.introduced_by_name
          ? `Introduced by ${options.contact.introduced_by_name}`
          : undefined;
  }
  return { title: others[0]?.first_name ?? '', subtitle, faces: others.slice(0, 1).map((m) => m.avatar) };
}

/**
 * In a group chat, the person the header and the menu are about: the requester sees the
 * person they were introduced to, the target sees the requester, the introducer sees the
 * requester. Direct chats: the other person.
 */
export function focusMember(detail: Pick<ChatDetail, 'kind' | 'me' | 'members'>): ChatMember | undefined {
  const others = detail.members;
  if (detail.kind === 'direct') return others[0];
  const wanted: MemberRole = detail.me.role === 'requester' ? 'target' : 'requester';
  return others.find((m) => m.role === wanted) ?? others[0];
}

export type GroupMenuVM = {
  title: string;
  viewProfileLabel: string;
  muteLabel: string;
  muteSub: string;
  reportLabel: string;
  reportSub: string;
  leaveLabel: string;
  leaveSub: string;
  cancelLabel: string;
};

export function groupMenu(focus: Pick<ChatMember, 'first_name'>, muted: boolean): GroupMenuVM {
  const name = focus.first_name;
  return {
    title: chatCopy.menu.title,
    viewProfileLabel: viewProfileLabel(name),
    muteLabel: muted ? chatCopy.menu.unmute : chatCopy.menu.mute,
    muteSub: muted ? chatCopy.menu.unmuteSub : chatCopy.menu.muteSub,
    reportLabel: `Report ${name}`,
    reportSub: chatCopy.menu.reportSub,
    leaveLabel: chatCopy.menu.leave,
    leaveSub: chatCopy.menu.leaveSub,
    cancelLabel: chatCopy.menu.cancel,
  };
}

/**
 * The direct chat menu (F14; not drawn), in the profile menu's style. Titled with their first
 * name. In this order: "View Sam's profile", Mute or Unmute, "Remove from network", "Report
 * Sam", "Block Sam" (danger), "Delete chat" (danger), then "Cancel". View profile and Remove
 * only while Sam is in my network (null otherwise: there is no profile to open and nothing to
 * remove).
 */
export type DirectMenuVM = {
  title: string;
  viewProfileLabel: string | null;
  muteLabel: string;
  muteSub: string;
  remove: { label: string; sub: string } | null;
  report: { label: string; sub: string };
  block: { label: string; sub: string };
  deleteLabel: string;
  cancelLabel: string;
};

export function directMenu(person: Pick<ChatMember, 'first_name'>, muted: boolean, inNetwork: boolean): DirectMenuVM {
  const name = person.first_name;
  const safety = profileMenuCopy(name);
  return {
    title: name,
    viewProfileLabel: inNetwork ? viewProfileLabel(name) : null,
    muteLabel: muted ? chatCopy.menu.unmute : chatCopy.menu.mute,
    muteSub: muted ? chatCopy.menu.unmuteSub : chatCopy.menu.muteSub,
    remove: inNetwork ? safety.remove : null,
    report: safety.report,
    block: safety.block,
    deleteLabel: chatCopy.deleteChat,
    cancelLabel: chatCopy.menu.cancel,
  };
}
