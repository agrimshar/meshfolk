// The Chats list: one row, its words, and its pages. Pure.
import type { ChatListItem, Message } from '@/lib/api.types';
import { chatTime, chatTimeSpoken } from '@/lib/clock';
import { routes } from '@/lib/routes';

import { chatTitle, introSubtitle, orderedOthers, type ChatHeaderVM } from './model';
import { systemText, type LocalMessage } from './thread';

/** How many chats one request brings (get_chats takes up to 100). */
export const CHATS_PAGE = 50;

type Previewed = Pick<ChatListItem, 'kind' | 'members' | 'last_message'>;

/** I am not among the members, so with both of the introduced people here it was me. */
function iIntroduced({ kind, members }: Pick<ChatListItem, 'kind' | 'members'>): boolean {
  return kind === 'intro' && ['requester', 'target'].every((role) => members.some((m) => m.role === role));
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * On one line: "Priya: Happy to. ..." in a group, the text alone in a direct chat, "You: ..." for
 * mine. An ask that "I can help" brought into a direct chat is not a message: the line says what
 * happened instead.
 */
export function previewLine({ kind, last_message: last, members }: Previewed, myId: string | undefined): string {
  if (!last) return '';
  const text = oneLine(last.preview);
  if (last.kind === 'system') return systemText(text, iIntroduced({ kind, members }));
  if (kind === 'direct' && last.kind === 'intro') {
    return last.sender_id === myId ? 'Can help with what you asked.' : 'You said you can help.';
  }
  if (last.sender_id && last.sender_id === myId) return `You: ${text}`;
  if (kind === 'intro' && last.sender_first_name) return `${last.sender_first_name}: ${text}`;
  return text;
}

/**
 * Who introduced whom, in a group chat: "Sam introduced you", "You introduced them". Null in a
 * direct chat, when the introducer deleted their account, and while the last line says it itself.
 */
export function introLine(item: Previewed): string | null {
  if (item.kind !== 'intro') return null;
  const introducer = item.members.find((m) => m.role === 'introducer');
  const line = introducer ? `${introducer.first_name} introduced you` : iIntroduced(item) ? 'You introduced them' : null;
  return line && item.last_message?.kind === 'system' && previewLine(item, undefined).startsWith(line) ? null : line;
}

/** What the header of a chat can say before the chat itself has loaded: what its row says. */
export function headerFromList(item: Pick<ChatListItem, 'kind' | 'members'>): ChatHeaderVM {
  const others = orderedOthers(item.members);
  const group = item.kind === 'intro';
  return {
    title: chatTitle(item.members),
    subtitle: group ? introSubtitle(iIntroduced(item) ? 'introducer' : 'requester', item.members) : undefined,
    faces: others.slice(0, group ? 2 : 1).map((m) => m.avatar),
  };
}

export type ChatRowVM = {
  id: string;
  title: string;
  /** Who introduced whom, in a group chat. */
  intro: string | null;
  /** The last message. */
  subtitle: string;
  /** One face (a direct chat) or two. */
  faces: number[];
  /** "9:41 PM", "Tue", "Nov 28". */
  time: string;
  /** Somebody else wrote since I last looked, or "I can help" brought my ask here. */
  unread: boolean;
  /** A message of mine here did not go: the subtitle says so. */
  failed: boolean;
  muted: boolean;
  /** The row in sentences, without "New" and "Muted": PersonRow adds those. */
  accessibilityLabel: string;
  href: string;
};

/** When something last happened in a chat: what the list is sorted by, and where a page ends. */
export function lastActivity(item: Pick<ChatListItem, 'created_at' | 'last_message'>): string {
  return item.last_message?.created_at ?? item.created_at;
}

/** A message of mine that the server does not have, and its chat. */
export type UnsentMessage = LocalMessage & { conversationId: string };

const timeOf = (at: string) => new Date(at).getTime();
const later = (a: string, b: string) => (timeOf(a) > timeOf(b) ? a : b);

/** The one message to show in a chat's row: one that failed, since it waits for me, else the last I wrote if nothing came after it. */
function unsentIn(item: ChatListItem, unsent: readonly UnsentMessage[]): UnsentMessage | undefined {
  const here = unsent.filter((m) => m.conversationId === item.id).sort((a, b) => timeOf(b.sentAt) - timeOf(a.sentAt));
  return here.find((m) => m.status === 'failed') ?? here.find((m) => timeOf(m.sentAt) > timeOf(lastActivity(item)));
}

export function chatRow(item: ChatListItem, myId: string | undefined, now: Date = new Date(), unsent?: UnsentMessage): ChatRowVM {
  const title = chatTitle(item.members);
  const intro = introLine(item);
  const failed = unsent?.status === 'failed';
  const subtitle = unsent ? `${failed ? 'Not sent' : 'You'}: ${oneLine(unsent.body)}` : previewLine(item, myId);
  const at = unsent ? later(unsent.sentAt, lastActivity(item)) : lastActivity(item);
  const said = [title, intro, subtitle, chatTimeSpoken(at, now)].filter(Boolean) as string[];
  return {
    id: item.id,
    title,
    intro,
    subtitle,
    faces: orderedOthers(item.members)
      .slice(0, item.kind === 'direct' ? 1 : 2)
      .map((m) => m.avatar),
    time: chatTime(at, now),
    unread: item.unread,
    failed,
    muted: item.muted,
    accessibilityLabel: said.map((words) => (/[.!?…]$/.test(words) ? words : `${words}.`)).join(' '),
    href: routes.chat(item.id),
  };
}

/**
 * Turns the list into rows. An unchanged chat keeps its row, so only what changed is drawn again.
 * A chat with a message of mine that the server does not have stands where that message puts it.
 */
export function chatRows(
  myId: string | undefined,
  now: Date,
): (list: readonly ChatListItem[], unsent?: readonly UnsentMessage[]) => ChatRowVM[] {
  const known = new WeakMap<ChatListItem, ChatRowVM>();
  return (list, unsent = []) => {
    const rows = list.map((item) => {
      const mine = unsent.length > 0 ? unsentIn(item, unsent) : undefined;
      if (mine) return { at: timeOf(later(mine.sentAt, lastActivity(item))), row: chatRow(item, myId, now, mine) };
      const row = known.get(item) ?? chatRow(item, myId, now);
      known.set(item, row);
      return { at: timeOf(lastActivity(item)), row };
    });
    if (unsent.length > 0) rows.sort((a, b) => b.at - a.at);
    return rows.map(({ row }) => row);
  };
}

/** The list once the server has a message of mine: its chat first, with that message as its last line. */
export function withSent(list: readonly ChatListItem[], message: Message): ChatListItem[] {
  const chat = list.find((c) => c.id === message.conversation_id);
  if (!chat || (chat.last_message && chat.last_message.id >= message.id)) return [...list];
  const { id, sender_id, kind, body, created_at } = message;
  const last_message = { id, sender_id, sender_first_name: null, kind, preview: body.slice(0, 160), created_at };
  return [{ ...chat, last_message }, ...list.filter((c) => c !== chat)];
}

/** Where the next page starts: `before` for getChats(). Undefined for the first page. */
export function nextChatsFrom(list: readonly ChatListItem[]): string | undefined {
  const last = list[list.length - 1];
  return last && lastActivity(last);
}

/** The list with a page after it, each chat once. */
export function withChats(list: readonly ChatListItem[], page: readonly ChatListItem[]): ChatListItem[] {
  const known = new Set(list.map((c) => c.id));
  return [...list, ...page.filter((c) => !known.has(c.id))];
}
