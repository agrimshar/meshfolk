import {
  type ChatDetail,
  chatDetail,
  chatList,
  type ChatListItem,
  type ListChatsOptions,
  type ListMessagesOptions,
  type Message,
  message,
  messages,
  type SendMessageInput,
} from '../contract/chats.ts';
import type { ConversationChannel, ConversationChannelHandlers, Unsubscribe } from '../contract/realtime.ts';
import { nothing, uuid, type Uuid } from '../contract/schema.ts';
import {
  type ApiContext,
  clampLimit,
  columnsOf,
  type ErrorLike,
  isApiError,
  unwrap,
} from './context.ts';
import { type Live, privateChannel, waitForSubscribed } from './live.ts';

const MESSAGE_COLUMNS = columnsOf(message);

/** A typer is dropped after this long without a new "typing" broadcast (the app repeats every 2 s). */
const TYPING_EXPIRES_MS = 6000;

/**
 * My own private Realtime channel in a conversation. The server sends me "typing" and "read"
 * broadcasts there (set_typing, mark_read) and only I may join it, while a current member.
 */
export function conversationTopic(conversationId: Uuid, userId: Uuid): string {
  return `conversation:${conversationId}:${userId}`;
}

/** Chats and messages. */
export function chatsApi({ client, myUserId }: ApiContext) {
  return {
    /** Onboarded. My direct chat with a contact (met or introduced), created if missing. Returns its id. */
    async openDirectChat(contactId: Uuid): Promise<Uuid> {
      return unwrap('open_direct_chat', uuid, client.rpc('open_direct_chat', { p_contact: contactId }));
    },

    /** Onboarded. The Chats list: members, last message, unread and muted, newest first; all of it, or a page. */
    async getChats(options: ListChatsOptions = {}): Promise<ChatListItem[]> {
      return unwrap(
        'get_chats',
        chatList,
        client.rpc('get_chats', { p_before: options.before, p_limit: options.limit }),
      );
    },

    /** A member. The chat screen: members with roles and read_at, and my own state. */
    async getChat(conversationId: Uuid): Promise<ChatDetail> {
      return unwrap('get_chat', chatDetail, client.rpc('get_chat', { p_conversation: conversationId }));
    },

    /**
     * A current member of a direct chat (fixes F14). Hides its messages so far from me only; a
     * new message brings the chat back. Group chats: not_allowed (use leaveConversation).
     */
    async deleteConversation(conversationId: Uuid): Promise<void> {
      await unwrap('delete_conversation', nothing, client.rpc('delete_conversation', { p_conversation: conversationId }));
    },

    /**
     * A member. A page of the chat, newest message first; fewer than `limit` means there are no
     * older ones. As fast in a chat of 5,000 as in one of 5. Others: not_allowed.
     */
    async getMessages(conversationId: Uuid, options: ListMessagesOptions = {}): Promise<Message[]> {
      return unwrap(
        'get_messages',
        messages,
        client.rpc('get_messages', {
          p_conversation: conversationId,
          p_before: options.before_id,
          p_limit: clampLimit(options.limit),
        }),
      );
    },

    /** The same by a direct read, as 1.x does it: slower in a long chat, and [] for others. */
    async listMessages(conversationId: Uuid, options: ListMessagesOptions = {}): Promise<Message[]> {
      let query = client
        .from('messages')
        .select(MESSAGE_COLUMNS)
        .eq('conversation_id', conversationId)
        .order('id', { ascending: false })
        .limit(clampLimit(options.limit));
      if (options.before_id !== undefined) query = query.lt('id', options.before_id);
      return unwrap('messages', messages, query);
    },

    /** A current member. Sends a text message (300 per hour). A retried client_id returns the stored message. (Direct insert.) */
    async sendMessage(input: SendMessageInput): Promise<Message> {
      const insert = client
        .from('messages')
        .insert({
          conversation_id: input.conversation_id,
          body: input.body,
          client_id: input.client_id ?? null,
        })
        .select(MESSAGE_COLUMNS)
        .single();
      try {
        return await unwrap('messages', message, insert);
      } catch (error) {
        const cause = isApiError(error) ? (error.cause as ErrorLike | undefined) : undefined;
        if (input.client_id && cause?.code === '23505') {
          const me = await myUserId();
          return unwrap(
            'messages',
            message,
            client
              .from('messages')
              .select(MESSAGE_COLUMNS)
              .eq('sender_id', me)
              .eq('client_id', input.client_id)
              .single(),
          );
        }
        throw error;
      }
    },

    /** A current member. Marks the chat read now and tells the other members' open screens. */
    async markRead(conversationId: Uuid): Promise<void> {
      await unwrap('mark_read', nothing, client.rpc('mark_read', { p_conversation: conversationId }));
    },

    /** A current member. Mute or unmute a chat for me. */
    async setMuted(conversationId: Uuid, muted: boolean): Promise<void> {
      await unwrap('set_muted', nothing, client.rpc('set_muted', { p_conversation: conversationId, p_muted: muted }));
    },

    /** A current member of a group (intro) chat. Leaves for good; posts "<name> left". */
    async leaveConversation(conversationId: Uuid): Promise<void> {
      await unwrap('leave_conversation', nothing, client.rpc('leave_conversation', { p_conversation: conversationId }));
    },
  };
}

/** Live chats: api.realtime.onMessage and joinConversation. */
export function chatsRealtime({ client, session }: ApiContext, live: Live) {
  return {
    /** Signed in. Calls back for each new message I may read (optionally one chat only). Resolves once listening. */
    async onMessage(
      handler: (message: Message) => void,
      options: { conversation_id?: Uuid } = {},
    ): Promise<Unsubscribe> {
      const only = options.conversation_id;
      return live.on('message', message, (m) => {
        if (!only || m.conversation_id === only) handler(m);
      });
    },

    /**
     * A current member. Joins my private channel in the chat for typing dots and read receipts.
     * Others: not_allowed. The server picks who hears what, so a blocked or departed member
     * never gets my typing, and nobody can type as me.
     */
    async joinConversation(
      conversationId: Uuid,
      handlers: ConversationChannelHandlers = {},
    ): Promise<ConversationChannel> {
      const { user, access_token } = await session();
      const me = user.id;
      await client.realtime.setAuth(access_token);

      // Who is typing now: id -> timer that drops them after TYPING_EXPIRES_MS of silence.
      const typers = new Map<Uuid, ReturnType<typeof setTimeout>>();
      const report = () => handlers.onTyping?.([...typers.keys()]);
      const forget = (id: Uuid) => {
        const timer = typers.get(id);
        if (timer !== undefined) clearTimeout(timer);
        typers.delete(id);
      };

      const channel = privateChannel(client, conversationTopic(conversationId, me));
      channel.on('broadcast', { event: 'typing' }, ({ payload }) => {
        const { user_id: id, typing } = (payload ?? {}) as { user_id?: unknown; typing?: unknown };
        if (typeof id !== 'string' || id === me) return;
        forget(id);
        if (typing === true) {
          typers.set(
            id,
            setTimeout(() => {
              typers.delete(id);
              report();
            }, TYPING_EXPIRES_MS),
          );
        }
        report();
      });
      channel.on('broadcast', { event: 'read' }, () => handlers.onRead?.());

      try {
        await waitForSubscribed(channel);
      } catch (error) {
        await client.removeChannel(channel);
        throw error;
      }

      return {
        async setTyping(typing: boolean) {
          await unwrap('set_typing', nothing, client.rpc('set_typing', { p_conversation: conversationId, p_typing: typing }));
        },
        async leave() {
          [...typers.keys()].forEach(forget);
          await client.removeChannel(channel);
        },
      };
    },
  };
}
