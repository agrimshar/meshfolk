// One chat: its words, its header, its people and its menus. Pure.
// The list is in chatList.ts, the messages in thread.ts, the first words in starters.ts.
import type { ChatDetail, ChatMember, MemberRole, NetworkContact } from '@/lib/api.types';
import { countPeople, joinNames, metInPersonLine, possessive } from '@/lib/format';
import { routes } from '@/lib/routes';

import { profileMenuCopy } from '../safety/model';

/** Words with no frame are decided here. */
export const chatCopy = {
  /** Over the thread. Messages wait too, not only answers. */
  offline: "You're offline. Your messages send when you're back.",
  /** Under a message that did not go. The line before them comes from src/lib/errors.ts. */
  notSent: { again: 'Try again', edit: 'Edit', discard: 'Discard' },
  /** The round button over the thread, once I have scrolled away from the newest message. */
  newest: { label: 'Go to the newest message', fresh: 'New messages. Go to the newest' },
  /** The chat menus (41, 42). What muting does is true with and without notifications on. */
  menu: {
    title: 'Group chat',
    mute: 'Mute',
    unmute: 'Unmute',
    muteSub: 'No notifications from this chat. Nobody is told.',
    unmuteSub: 'This chat can send you notifications again.',
    muted: 'Muted.',
    unmuted: 'Unmuted.',
    leave: 'Leave chat',
    leaveSub: "The others see that you left. You can't rejoin.",
    cancel: 'Cancel',
  },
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
  /** In place of the composer in a group chat I left. */
  left: 'You left this chat. You can still read it.',
  /** "People in this chat" (F14), and a row's second line. */
  people: { title: 'People in this chat', met: 'Met in person', introduced: 'Introduced', notConnected: 'Not connected', blocked: 'Blocked' },
  /** The menu of somebody in the chat whose profile I cannot open. */
  person: { notConnected: "You're not connected." },
  /** The direct chat menu's own item (F14). */
  deleteChat: 'Delete chat',
  /** The thread, for a screen reader (web), what it says when something changes, and under a message on its way. */
  thread: { label: 'Messages', notSent: 'Your message was not sent.', sending: 'Sending', waiting: 'Waiting to send' },
  /** The menu of one message. */
  message: {
    copy: 'Copy',
    copied: 'Copied.',
    copyFailed: "That didn't copy. Try again.",
    openLink: 'Open link',
    report: 'Report message',
    reportSub: 'Only the meshfolk team sees a report.',
    cancel: 'Cancel',
  },
  /** Before a link in a message opens. */
  link: {
    title: 'Open this link?',
    body: 'It opens outside meshfolk.',
    confirm: 'Open link',
    cancel: 'Cancel',
    failed: "That link didn't open.",
  },
} as const;

/**
 * In place of a chat that was here and is gone: its other person, or everybody else in it, deleted
 * their account. It says what that means for this chat and not why.
 */
export function goneLine(detail: Pick<ChatDetail, 'kind' | 'members'>): string {
  const [other] = detail.members;
  return detail.kind === 'direct' && other
    ? `Your chat with ${other.first_name} is gone. New messages can't be sent there.`
    : 'This chat is gone. Nobody else is in it any more.';
}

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
  /** "Met in person", "Introduced by Sam" ("Introduced" once Sam is gone), "Not connected", "Blocked". */
  subtitle: string;
  /** memberHref. Null: a press opens what I can do about them (personMenu). */
  href: string | null;
  accessibilityLabel: string;
};

/** Everyone in the chat but me, in title order; members who left are not in it any more. */
export function chatPeople(members: readonly ChatMember[], blocked: readonly string[] = []): ChatPersonVM[] {
  return orderedOthers(members.filter((m) => !m.left_at)).map((m) => {
    const subtitle = blocked.includes(m.id) ? chatCopy.people.blocked : howConnected(m);
    return {
      id: m.id,
      firstName: m.first_name,
      face: m.avatar,
      weakTie: m.kind === 'introduced',
      subtitle,
      href: memberHref(m),
      accessibilityLabel: `${m.first_name}. ${subtitle}`,
    };
  });
}

function howConnected({ kind, introduced_by_name: by }: Pick<ChatMember, 'kind' | 'introduced_by_name'>): string {
  if (kind === 'met') return chatCopy.people.met;
  if (kind === 'introduced') return by ? `Introduced by ${by}` : chatCopy.people.introduced;
  return chatCopy.people.notConnected;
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

type MenuLine = { label: string; sub: string };

/**
 * The group chat menu (41, 42), in this order: "People in this chat", Mute or Unmute, "Report
 * Agrim", "Block Agrim" (danger; not once I have), "Leave chat" (danger), then "Cancel". Report and
 * Block are about focusMember; everybody else is in "People in this chat".
 */
export type GroupMenuVM = {
  title: string;
  /** Null once the others left: nobody to show. */
  people: string | null;
  mute: MenuLine;
  report: MenuLine;
  block: MenuLine | null;
  leave: MenuLine;
  cancelLabel: string;
};

const muteLine = (muted: boolean): MenuLine =>
  muted
    ? { label: chatCopy.menu.unmute, sub: chatCopy.menu.unmuteSub }
    : { label: chatCopy.menu.mute, sub: chatCopy.menu.muteSub };

const NO_MORE_MESSAGES = "You won't see each other's messages from now on.";

/** Block, for somebody I share a group chat with: the chat stays, we stop hearing each other. */
function blockHere(person: Pick<ChatMember, 'first_name' | 'kind'>): MenuLine {
  const { block } = profileMenuCopy(person.first_name);
  return person.kind ? block : { ...block, sub: NO_MORE_MESSAGES };
}

export function groupMenu(
  focus: Pick<ChatMember, 'first_name' | 'kind'>,
  { muted, blocked = false, alone = false }: { muted: boolean; blocked?: boolean; alone?: boolean },
): GroupMenuVM {
  return {
    title: chatCopy.menu.title,
    people: alone ? null : chatCopy.people.title,
    mute: muteLine(muted),
    report: profileMenuCopy(focus.first_name).report,
    block: blocked ? null : blockHere(focus),
    leave: { label: chatCopy.menu.leave, sub: chatCopy.menu.leaveSub },
    cancelLabel: chatCopy.menu.cancel,
  };
}

/** What I can do about somebody in a group chat who is not in my network. */
export type PersonMenuVM = { title: string; line: string; report: MenuLine; block: MenuLine | null; cancelLabel: string };

export function personMenu(person: Pick<ChatMember, 'first_name' | 'kind'>, blocked: boolean): PersonMenuVM {
  return {
    title: person.first_name,
    line: blocked ? chatCopy.people.blocked : chatCopy.person.notConnected,
    report: profileMenuCopy(person.first_name).report,
    block: blocked ? null : blockHere(person),
    cancelLabel: chatCopy.menu.cancel,
  };
}

/** The Block confirm for somebody who is not in my network: there is nothing to leave. */
export function blockApartBody(name: string): string {
  return `${name} can't message you or ask you for help, and won't see you in search. ${name} isn't told. You can unblock in Settings.`;
}

/** The Block confirm in a group chat: we may never have been connected, and the chat goes on. */
export function blockHereBody(name: string): string {
  return `This chat goes on, but you and ${name} won't see each other's messages. ${name} can't ask you for help, and won't see you in search. ${name} isn't told. You can unblock in Settings.`;
}

/** After a block in a group chat: the chat goes on, and this is what changed in it. */
export function blockedHereLine(name: string): string {
  return `Blocked ${name}. ${NO_MORE_MESSAGES}`;
}

/**
 * The direct chat menu (F14; not drawn), in the profile menu's style. Titled with their first
 * name. In this order: "View Sam's profile", Mute or Unmute, "Remove from network", "Report
 * Sam", "Block Sam" (danger), "Delete chat" (danger), then "Cancel". View profile and Remove
 * only while Sam is in my network (null otherwise: there is no profile to open and nothing to
 * remove, and a block does not say that Sam leaves it).
 */
export type DirectMenuVM = {
  title: string;
  viewProfileLabel: string | null;
  mute: MenuLine;
  remove: MenuLine | null;
  report: MenuLine;
  block: MenuLine;
  deleteLabel: string;
  cancelLabel: string;
};

export function directMenu(person: Pick<ChatMember, 'first_name'>, muted: boolean, inNetwork: boolean): DirectMenuVM {
  const name = person.first_name;
  const safety = profileMenuCopy(name);
  return {
    title: name,
    viewProfileLabel: inNetwork ? viewProfileLabel(name) : null,
    mute: muteLine(muted),
    remove: inNetwork ? safety.remove : null,
    report: safety.report,
    block: inNetwork ? safety.block : { ...safety.block, sub: `${name} can't reach you.` },
    deleteLabel: chatCopy.deleteChat,
    cancelLabel: chatCopy.menu.cancel,
  };
}
