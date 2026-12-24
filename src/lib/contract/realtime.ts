// Live channels: what api.realtime hands out. Rows arrive as Message and AppNotification.
import type { Uuid } from './schema.ts';

export type Unsubscribe = () => Promise<void>;

/**
 * My live channel, which every on... listener shares:
 * - live:    joined; what happens now arrives now.
 * - waiting: joining, or rejoining by itself after a lost connection.
 * - closed:  nobody listens, or the server closed it. It does not come back: listen again.
 */
export type LiveStatus = 'live' | 'waiting' | 'closed';

export interface ConversationChannelHandlers {
  /** Ids of the other members typing now. Sent by the server; a typer drops out after 6 s of silence. */
  onTyping?: (typingUserIds: Uuid[]) => void;
  /** Someone opened the chat: refetch getChat() for read_at. */
  onRead?: () => void;
}

export interface ConversationChannel {
  /** Tell the other members I am typing (true) or stopped (false); throttle calls to one per 2 seconds. */
  setTyping: (typing: boolean) => Promise<void>;
  leave: Unsubscribe;
}
