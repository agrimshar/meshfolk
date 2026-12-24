// Chats: the list, one chat, its messages.
import { connectionKind, person } from './people.ts';
import { bool, type Infer, int, type IsoDateTime, isoDateTime, list, nullable, object, oneOf, text, uuid, type Uuid } from './schema.ts';

export const conversationKind = oneOf('direct', 'intro');
export type ConversationKind = Infer<typeof conversationKind>;

export const memberRole = oneOf('member', 'introducer', 'requester', 'target');
/** introducer, requester and target in an intro chat; member in a direct chat. */
export type MemberRole = Infer<typeof memberRole>;

export const messageKind = oneOf('text', 'intro', 'system');
export type MessageKind = Infer<typeof messageKind>;

export const chatListMember = object({ ...person.fields, role: memberRole, left: bool });
export type ChatListMember = Infer<typeof chatListMember>;

export const lastMessage = object({
  id: int(1),
  /** Null for a system line. */
  sender_id: nullable(uuid),
  sender_first_name: nullable(text),
  kind: messageKind,
  /** The first 160 characters. */
  preview: text,
  created_at: isoDateTime,
});
export type LastMessage = Infer<typeof lastMessage>;

export const chatListItem = object({
  id: uuid,
  kind: conversationKind,
  created_at: isoDateTime,
  /** Everyone but me. Title: "Priya and Sam". */
  members: list(chatListMember),
  last_message: nullable(lastMessage),
  /** Something new from somebody else, or my ask that "I can help" just brought here. */
  unread: bool,
  muted: bool,
});
/** One row of Inbox, Chats. */
export type ChatListItem = Infer<typeof chatListItem>;

export const chatList = list(chatListItem);

/** A page of the list. Without options getChats() returns every chat. */
export interface ListChatsOptions {
  /**
   * Chats older than this: the time of the last one I have, exactly as the server sent it (its
   * last_message.created_at, or its own created_at when it has no message).
   */
  before?: IsoDateTime;
  /** 1 to 100. A page holds a few more when chats share its last time; fewer means the end. */
  limit?: number;
}

export const chatMember = object({
  ...person.fields,
  role: memberRole,
  joined_at: isoDateTime,
  /** Shown only if they left before I did, and before a block between us. */
  left_at: nullable(isoDateTime),
  /**
   * How I am connected to this member now: 'met', 'introduced', or null (not connected, or a
   * removal or block). For "People in this chat".
   */
  kind: nullable(connectionKind),
  /** "Introduced by Sam", when kind is 'introduced' (null if Sam deleted their account). */
  introduced_by_name: nullable(text),
  /**
   * When this member last opened the chat. Show "Read 12:41" under my newest message when a
   * member's read_at is at or after that message's created_at. Never passes a message of mine
   * that did not reach them (a block, or a direct chat while not connected), and stands still
   * from a block between us on. null once I have left the chat.
   */
  read_at: nullable(isoDateTime),
});
export type ChatMember = Infer<typeof chatMember>;

export const chatDetail = object({
  id: uuid,
  kind: conversationKind,
  created_at: isoDateTime,
  /**
   * I may send now. False after I left a group chat, and in a direct chat when neither of us
   * has the other in their network (a both-ways removal, or a block): show "You're not
   * connected. Scan each other's code in person to connect again." in place of the composer
   * (fixes F20).
   */
  can_send: bool,
  me: object({
    role: memberRole,
    read_at: nullable(isoDateTime),
    muted: bool,
    left_at: nullable(isoDateTime),
  }),
  /** Everyone but me. In an intro chat, roles say who introduced whom. */
  members: list(chatMember),
});
/** The chat screen, apart from the messages. */
export type ChatDetail = Infer<typeof chatDetail>;

export const message = object({
  /** The newer message of a chat has the larger id. Says nothing else: not a count, not a time. */
  id: int(1),
  conversation_id: uuid,
  /** Null for a system line ("Priya left"). For kind 'intro' it is the introducer. */
  sender_id: nullable(uuid),
  kind: messageKind,
  body: text,
  client_id: nullable(uuid),
  created_at: isoDateTime,
});
/** One message. Order by id. */
export type Message = Infer<typeof message>;

export const messages = list(message);

export interface SendMessageInput {
  conversation_id: Uuid;
  /** 1 to 2,000 characters, not blank. */
  body: string;
  /** A uuid the app makes per message. A retry with the same id is stored once. */
  client_id?: Uuid;
}

export interface ListMessagesOptions {
  /** Messages older than this id (paging up). */
  before_id?: number;
  /** 1 to 100, default 50. */
  limit?: number;
}
