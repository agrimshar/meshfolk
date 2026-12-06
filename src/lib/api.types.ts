// Meshfolk backend contract: the shapes createApi() (src/lib/api.ts) returns.
// Data fields are snake_case, exactly as the server sends them. Times are ISO 8601 strings.
// Tags are lowercase ("angel-investing"); show them in sentence case ("Angel investing").
//
// This file is types only. It has no runtime code and imports nothing.

export type Uuid = string;
export type IsoDateTime = string;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Every failed call throws an ApiError with one of these codes. They are generic on purpose:
 * none says whether a person, token, request or block exists.
 * - unauthenticated: no session, it expired, or its account was deleted. Sign in again.
 * - needs_profile:   signed in but onboarding is not finished (no profile row yet).
 * - invalid_input:   the caller's own input broke a size or format limit.
 * - rate_limited:    too many requests, messages, reports or live QR codes; try later.
 * - not_allowed:     not possible: missing, not yours, already answered, expired, blocked or
 *                    not connected. Pick the words from the screen (for a scan: "That code has
 *                    expired"; for a request: "This request has closed").
 * - network:         the call did not reach the server (offline). Queue and retry.
 * - unknown:         anything else. Log it; show a generic failure.
 */
export type ApiErrorCode =
  | 'unauthenticated'
  | 'needs_profile'
  | 'invalid_input'
  | 'rate_limited'
  | 'not_allowed'
  | 'network'
  | 'unknown';

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/** A person as others may see them in a list. avatar is a monster face, 0 to 7. */
export interface Person {
  id: Uuid;
  first_name: string;
  avatar: number;
}

/** My own profile row. */
export interface MyProfile extends Person {
  bio: string | null;
  tags: string[];
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

/** Arguments of updateProfile(). Leave a field out to keep it. bio '' clears it; tags [] clears them. */
export interface UpdateProfileInput {
  first_name?: string;
  bio?: string;
  tags?: string[];
  avatar?: number;
}

export type ConnectionKind = 'met' | 'introduced';

/** The person I just connected with by scanning: the Connected popup. */
export interface ConnectedContact extends Person {
  bio: string | null;
  tags: string[];
  /** "Met in person, Nov 12". */
  connected_at: IsoDateTime;
}

/** One of my contacts in the Network tab or All people. */
export interface NetworkContact extends Person {
  tags: string[];
  kind: ConnectionKind;
  connected_at: IsoDateTime;
  /** "Introduced by Sam" (introduced contacts only; null if that person deleted their account). */
  introduced_by_name: string | null;
  /** The later of when we connected and our last message in any shared chat. */
  last_active_at: IsoDateTime;
  /** Met contacts: 1 is closest. Draw ranks 1 to 8 as petals. Introduced: null, never a petal. */
  closeness_rank: number | null;
}

/** A met contact's Connection profile: the sentence is visible. */
export interface MetProfile extends Person {
  kind: 'met';
  tags: string[];
  connected_at: IsoDateTime;
  bio: string | null;
  introduced_by_name: null;
  intro_conversation_id: null;
}

/** An introduced contact's screen: no sentence (product rule 3). */
export interface IntroducedProfile extends Person {
  kind: 'introduced';
  tags: string[];
  connected_at: IsoDateTime;
  bio: null;
  introduced_by_name: string | null;
  /** "Open group chat": our intro chat, if I have not left it. */
  intro_conversation_id: Uuid | null;
}

export type ContactProfile = MetProfile | IntroducedProfile;

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchInput {
  /** The ask as typed. Matched by word stem without AI. At most 500 characters. */
  text?: string;
  /** Tags to match exactly, e.g. the subset ai.tagsFromAsk() returned. */
  tags?: string[];
}

/** "Already connected": a contact who matches, by name. */
export interface DirectMatch extends Person {
  tags: string[];
  kind: ConnectionKind;
  introduced_by_name: string | null;
  /** Which of their tags the ask hit. */
  matched_tags: string[];
}

/** "Through your connections": "Sam, 2 people can help". A count only, never names. */
export interface ThroughMatch {
  mutual: Person;
  count: number;
}

export interface SearchResult {
  /** The tags the ask matched among the people found: show as chips. */
  tags: string[];
  direct: DirectMatch[];
  through: ThroughMatch[];
}

// ---------------------------------------------------------------------------
// Introduction requests
// ---------------------------------------------------------------------------

export type RequestRole = 'requester' | 'mutual' | 'target';

/**
 * The status as I may see it.
 * - needs_answer: it waits for me (mutual: Vouch or Pass; target: Accept or Ignore).
 * - waiting:      open, and it waits for someone else: the requester's "Waiting", and the
 *                 mutual's after vouching.
 * - accepted:     the group chat exists; conversation_id opens it.
 * - closed:       shown to everyone on the request the moment it closes. One status and one
 *                 shape for pass, ignore, block and expiry: no reason, no decision time.
 *                 One exception: if I asked, and my own block closed the request because I
 *                 blocked its target before they accepted, it stays "waiting" to me until its
 *                 7 days end, then reads closed like an expiry (so a block never tells me who
 *                 the target is).
 */
export type RequestStatus = 'needs_answer' | 'waiting' | 'accepted' | 'closed';

/** My own action on it, if any: "You vouched for Leo", "You passed", "You ignored". */
export type RequestOutcome = 'vouched' | 'passed' | 'ignored' | null;

export interface InboxRequest {
  id: Uuid;
  role: RequestRole;
  status: RequestStatus;
  outcome: RequestOutcome;
  requester: Person;
  mutual: Person;
  /** The person introduced. Requester: null until accepted. Mutual: after vouching. Target: me. */
  target: Person | null;
  /** The ask. */
  message: string;
  /** The ask's tags (may be empty). The topic line uses the first one: "Fundraising. Today". */
  tags: string[];
  /** The mutual's note. Requester: null until accepted. */
  vouch_note: string | null;
  /** When it was asked. Null for the target. */
  asked_at: IsoDateTime | null;
  /** When the mutual vouched ("Sam vouches for Agrim, 2 min ago"). Null for the requester. */
  vouched_at: IsoDateTime | null;
  /** The group chat, when accepted and I am still in it. */
  conversation_id: Uuid | null;
}

/** Someone the mutual may vouch for. matched_tags empty means "no tag match; any eligible contact". */
export interface VouchCandidate extends Person {
  tags: string[];
  matched_tags: string[];
}

export interface CreateIntroRequestInput {
  mutual_id: Uuid;
  /** The ask, 1 to 500 characters. */
  message: string;
  /** The chips from the search; [] for an ask from a profile. */
  tags?: string[];
}

export interface SubmitVouchInput {
  request_id: Uuid;
  target_id: Uuid;
  /** The one line note, 1 to 500 characters. It becomes the first message of the group chat. */
  note: string;
}

// ---------------------------------------------------------------------------
// Chats
// ---------------------------------------------------------------------------

export type ConversationKind = 'direct' | 'intro';
/** introducer, requester and target in an intro chat; member in a direct chat. */
export type MemberRole = 'member' | 'introducer' | 'requester' | 'target';
export type MessageKind = 'text' | 'intro' | 'system';

export interface ChatListMember extends Person {
  role: MemberRole;
  left: boolean;
}

export interface LastMessage {
  id: number;
  /** Null for a system line. */
  sender_id: Uuid | null;
  sender_first_name: string | null;
  kind: MessageKind;
  /** The first 160 characters. */
  preview: string;
  created_at: IsoDateTime;
}

/** One row of Inbox, Chats. */
export interface ChatListItem {
  id: Uuid;
  kind: ConversationKind;
  created_at: IsoDateTime;
  /** Everyone but me. Title: "Priya and Sam". */
  members: ChatListMember[];
  last_message: LastMessage | null;
  unread: boolean;
  muted: boolean;
}

export interface ChatMember extends Person {
  role: MemberRole;
  joined_at: IsoDateTime;
  /** Once I have left: shown only if they left before me. */
  left_at: IsoDateTime | null;
  /**
   * When this member last opened the chat. Show "Read 12:41" under my newest message when a
   * member's read_at is at or after that message's created_at. Never passes a message of mine
   * that did not reach them (a block, or a direct chat while not connected). null once I have
   * left the chat.
   */
  read_at: IsoDateTime | null;
}

/** The chat screen, apart from the messages. */
export interface ChatDetail {
  id: Uuid;
  kind: ConversationKind;
  created_at: IsoDateTime;
  me: {
    role: MemberRole;
    read_at: IsoDateTime | null;
    muted: boolean;
    left_at: IsoDateTime | null;
  };
  /** Everyone but me. In an intro chat, roles say who introduced whom. */
  members: ChatMember[];
}

/** A row of the messages table. Order by id. */
export interface Message {
  id: number;
  conversation_id: Uuid;
  /** Null for a system line ("Priya left"). For kind 'intro' it is the introducer. */
  sender_id: Uuid | null;
  kind: MessageKind;
  body: string;
  client_id: Uuid | null;
  created_at: IsoDateTime;
}

export interface SendMessageInput {
  conversation_id: Uuid;
  /** 1 to 2,000 characters, not blank. */
  body: string;
  /** A uuid the app makes per message. A retry with the same id is stored once. */
  client_id?: Uuid;
}

export interface ListMessagesOptions {
  /** Return messages older than this id (paging up). */
  before_id?: number;
  /** 1 to 100, default 50. */
  limit?: number;
}

// ---------------------------------------------------------------------------
// Notifications (ids and a kind only)
// ---------------------------------------------------------------------------

/**
 * - connected:      a scan connected me with actor_id. Show Connected; on Meet, fetch a new code.
 * - intro_request:  someone asked me (as mutual) for an introduction: request_id.
 * - intro_vouched:  someone vouched for an introduction to me (as target): request_id.
 * - intro_accepted: my request (as requester or mutual) was accepted: request_id, conversation_id.
 */
export type NotificationKind = 'connected' | 'intro_request' | 'intro_vouched' | 'intro_accepted';

export interface AppNotification {
  id: number;
  user_id: Uuid;
  kind: NotificationKind;
  request_id: Uuid | null;
  conversation_id: Uuid | null;
  actor_id: Uuid | null;
  created_at: IsoDateTime;
}

export interface ListNotificationsOptions {
  /** Only notifications with a larger id (catching up after reconnect). Oldest first. */
  after_id?: number;
  /** 1 to 100, default 50. */
  limit?: number;
}

// ---------------------------------------------------------------------------
// Safety
// ---------------------------------------------------------------------------

export interface BlockedPerson extends Person {
  blocked_at: IsoDateTime;
}

export type ReportReason = 'spam' | 'harassment' | 'impersonation' | 'other';

export interface ReportInput {
  user_id: Uuid;
  reason: ReportReason;
  /** Optional, at most 500 characters. */
  note?: string;
}

// ---------------------------------------------------------------------------
// QR and tips
// ---------------------------------------------------------------------------

export interface QrToken {
  /** Put it in the https link inside the QR code. Valid once, until expires_at (60 seconds). */
  token: string;
  expires_at: IsoDateTime;
}

export type TipId = 'network' | 'meet' | 'inbox';

// ---------------------------------------------------------------------------
// AI (the `ai` Edge Function)
// ---------------------------------------------------------------------------

/**
 * AI never blocks the app. 'unavailable' covers no key, timeout (4 s), a bad model answer,
 * network failure, more than 60 AI calls in the last hour, and no profile yet (every action but
 * tagsFromBio, which onboarding uses before the profile exists): keep the keyword results and
 * the plain text field.
 */
export type AiResult<T> = { status: 'ok'; data: T } | { status: 'unavailable' };

export interface DraftIntroInput {
  ask: string;
  mutual_first_name: string;
}

export interface DraftVouchInput {
  ask: string;
  requester_first_name: string;
  target_first_name: string;
}

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------

export type Unsubscribe = () => Promise<void>;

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
