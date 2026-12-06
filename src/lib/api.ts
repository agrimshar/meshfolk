// Meshfolk backend contract. The app talks to Supabase only through createApi(client).
//
//   const api = createApi(supabase);
//   const inbox = await api.getInbox();
//
// Every method needs a signed-in client unless it says otherwise, and throws ApiError on
// failure (see ApiErrorCode in api.types.ts). Methods map one to one to the Postgres
// functions in supabase/migrations, plus the direct table reads and the one insert the app
// may do (messages, my notifications; sending a message) and the `ai` Edge Function.
//
// Only `import type` from @supabase/supabase-js, so this file loads without node_modules.

import type {
  RealtimeChannel,
  RealtimePostgresInsertPayload,
  SupabaseClient,
} from '@supabase/supabase-js';
import type { Database } from './database.types';
import type {
  AiResult,
  ApiErrorCode,
  AppNotification,
  AskStatus,
  BioFromSpeech,
  BlockedPerson,
  BumpResult,
  ChatDetail,
  ChatListItem,
  ConnectedContact,
  ContactProfile,
  ConversationChannel,
  ConversationChannelHandlers,
  CreateIntroRequestInput,
  DraftIntroInput,
  DraftVouchInput,
  InboxRequest,
  IsoDateTime,
  ListMessagesOptions,
  ListNotificationsOptions,
  Message,
  MyProfile,
  NetworkContact,
  QrToken,
  RedeemOutcome,
  RedeemResult,
  ReportInput,
  SearchInput,
  SearchResult,
  SendMessageInput,
  SubmitVouchInput,
  SuggestAsksInput,
  TipId,
  Unsubscribe,
  UpdateProfileInput,
  Uuid,
  VouchCandidate,
} from './api.types';

export type MeshfolkClient = SupabaseClient<Database>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, options?: { cause?: unknown }) {
    super(code, options);
    this.name = 'ApiError';
    this.code = code;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

// The codes the database raises as the exception message (supabase/migrations).
const SERVER_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  'unauthenticated',
  'needs_profile',
  'invalid_input',
  'rate_limited',
  'not_allowed',
  'ask_open',
  'ask_cooldown',
  'ask_open_limit',
  'ask_daily_limit',
]);

// Postgres errors caused by the caller's own input (too long, bad uuid, check constraint).
const INPUT_SQLSTATES: ReadonlySet<string> = new Set([
  '22001', // string_data_right_truncation
  '22003', // numeric_value_out_of_range
  '22P02', // invalid_text_representation (a malformed uuid)
  '22023', // invalid_parameter_value
  '23502', // not_null_violation
  '23514', // check_violation
]);

interface ErrorLike {
  message?: string;
  code?: string;
}

function toApiError(error: ErrorLike, status: number): ApiError {
  const message = error.message ?? '';
  if (SERVER_CODES.has(message)) {
    return new ApiError(message as ApiErrorCode, { cause: error });
  }
  const code = error.code ?? '';
  // 42501 is "permission denied": no execute grant for a signed-out caller (401), or an RLS
  // check that failed for a signed-in one (403).
  if (code === '42501') {
    return new ApiError(status === 401 ? 'unauthenticated' : 'not_allowed', { cause: error });
  }
  if (code.startsWith('PGRST30') || status === 401) {
    return new ApiError('unauthenticated', { cause: error });
  }
  if (INPUT_SQLSTATES.has(code)) {
    return new ApiError('invalid_input', { cause: error });
  }
  if (status === 0 || /fetch|network/i.test(message)) {
    return new ApiError('network', { cause: error });
  }
  return new ApiError('unknown', { cause: error });
}

interface PostgrestLikeResponse {
  data: unknown;
  error: ErrorLike | null;
  status: number;
}

async function unwrap<T>(request: PromiseLike<PostgrestLikeResponse>): Promise<T> {
  let response: PostgrestLikeResponse;
  try {
    response = await request;
  } catch (cause) {
    throw new ApiError('network', { cause });
  }
  if (response.error) {
    throw toApiError(response.error, response.status);
  }
  return response.data as T;
}

// ---------------------------------------------------------------------------
// Constants shared with the server
// ---------------------------------------------------------------------------

const MESSAGE_COLUMNS = 'id, conversation_id, sender_id, kind, body, client_id, created_at';
const NOTIFICATION_COLUMNS = 'id, user_id, kind, request_id, conversation_id, actor_id, created_at';

/**
 * My own private Realtime channel in a conversation. The server sends me "typing" and "read"
 * broadcasts there (set_typing, mark_read) and only I may join it, while a current member.
 */
export function conversationTopic(conversationId: Uuid, userId: Uuid): string {
  return `conversation:${conversationId}:${userId}`;
}

/** A typer is dropped after this long without a new "typing" broadcast (the app repeats every 2 s). */
const TYPING_EXPIRES_MS = 6000;

function clampLimit(limit: number | undefined): number {
  if (limit === undefined) return 50;
  return Math.min(100, Math.max(1, Math.floor(limit)));
}

let channelCounter = 0;
function uniqueChannelName(prefix: string): string {
  channelCounter += 1;
  return `${prefix}:${Date.now().toString(36)}:${channelCounter}`;
}

function waitForSubscribed(channel: RealtimeChannel): Promise<void> {
  return new Promise((resolve, reject) => {
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') resolve();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        reject(new ApiError(status === 'CHANNEL_ERROR' ? 'not_allowed' : 'network', { cause: err }));
      }
    });
  });
}

// ---------------------------------------------------------------------------
// The API
// ---------------------------------------------------------------------------

export function createApi(client: MeshfolkClient) {
  async function myUserId(): Promise<Uuid> {
    const { data } = await client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new ApiError('unauthenticated');
    return id;
  }

  async function invokeAi<T>(
    body: Record<string, unknown>,
    pick: (data: Record<string, unknown>) => T | undefined,
  ): Promise<AiResult<T>> {
    let result: { data: unknown; error: unknown };
    try {
      // The function gives the model 4 s; 6 s here covers the hop and a cold start, so the
      // app always falls back to keywords quickly.
      result = await client.functions.invoke('ai', { body, timeout: 6000 });
    } catch {
      return { status: 'unavailable' };
    }
    if (result.error) {
      const response = (result.error as { context?: { status?: number } }).context;
      if (response?.status === 401) throw new ApiError('unauthenticated', { cause: result.error });
      if (response?.status === 400) throw new ApiError('invalid_input', { cause: result.error });
      return { status: 'unavailable' };
    }
    const data = result.data as Record<string, unknown> | null;
    if (data && data.status === 'ok') {
      const value = pick(data);
      if (value !== undefined) return { status: 'ok', data: value };
    }
    return { status: 'unavailable' };
  }

  const pickTags = (data: Record<string, unknown>) =>
    Array.isArray(data.tags) && data.tags.every((t) => typeof t === 'string')
      ? (data.tags as string[])
      : undefined;
  const pickText = (data: Record<string, unknown>) =>
    typeof data.text === 'string' ? data.text : undefined;
  const pickBio = (data: Record<string, unknown>): BioFromSpeech | undefined =>
    typeof data.bio === 'string' && Array.isArray(data.tags) && data.tags.every((t) => typeof t === 'string')
      ? { bio: data.bio, tags: data.tags as string[] }
      : undefined;
  const pickAsks = (data: Record<string, unknown>) =>
    Array.isArray(data.asks) && data.asks.length > 0 && data.asks.every((a) => typeof a === 'string')
      ? (data.asks as string[])
      : undefined;

  return {
    // -- Profile -------------------------------------------------------------

    /**
     * Signed in. My profile row, or null if onboarding is not finished. unauthenticated when
     * the session belongs to an account that was deleted (never null for it).
     */
    async getMyProfile(): Promise<MyProfile | null> {
      return unwrap<MyProfile | null>(client.rpc('get_my_profile'));
    },

    /** Signed in. Creates my profile at the end of onboarding (first_name required) or updates it. Returns it. */
    async updateProfile(input: UpdateProfileInput): Promise<MyProfile> {
      return unwrap<MyProfile>(
        client.rpc('update_profile', {
          p_first_name: input.first_name,
          p_bio: input.bio,
          p_tags: input.tags,
          p_avatar: input.avatar,
        }),
      );
    },

    /**
     * Signed in. Deletes my account and everything that hangs off it, for good (see
     * supabase/migrations/20261205000700_delete_account.sql). Needs the server: never queue it.
     * Sign out on this device afterwards.
     */
    async deleteAccount(): Promise<void> {
      await unwrap<null>(client.rpc('delete_account'));
    },

    /** Onboarded. The guided tour is finished or skipped, on every device. Returns tour_done_at; a repeat call returns the first time. */
    async markTourDone(): Promise<IsoDateTime> {
      return unwrap<IsoDateTime>(client.rpc('mark_tour_done'));
    },

    // -- QR -----------------------------------------------------------------

    /**
     * Onboarded. A new code for my Meet screen, valid once for 60 seconds. My older codes stop
     * working 5 seconds later. At most 90 new codes an hour (then rate_limited).
     */
    async createQrToken(): Promise<QrToken> {
      return unwrap<QrToken>(client.rpc('create_qr_token'));
    },

    /**
     * Onboarded. Redeems a scanned code: what the scan did (RedeemOutcome) and who it was.
     * Expired, used, own or blocked: not_allowed. The server sends the contact's fields and
     * `outcome` side by side (TestFlight build 1 reads the contact alone); this splits them.
     */
    async redeemQrToken(token: string): Promise<RedeemResult> {
      const { outcome, ...contact } = await unwrap<ConnectedContact & { outcome: RedeemOutcome }>(
        client.rpc('redeem_qr_token', { p_token: token }),
      );
      return { outcome, contact };
    },

    /**
     * Onboarded. My phone felt a bump: the server pairs it with another person's bump that
     * arrives within 1.5 seconds. A match answers like a scan; else `waiting` (ask bumpStatus).
     * A blocked pair never matches. At most 60 calls in 10 minutes (then rate_limited).
     */
    async bumpConnect(): Promise<BumpResult> {
      return unwrap<BumpResult>(client.rpc('bump_connect'));
    },

    /** Onboarded. What became of my last bump (the last 10 seconds): the match, or `waiting`. */
    async bumpStatus(): Promise<BumpResult> {
      return unwrap<BumpResult>(client.rpc('bump_status'));
    },

    // -- Network ------------------------------------------------------------

    /** Onboarded. My met contacts (closest first) and my introduced contacts. Nobody else. */
    async getNetwork(): Promise<NetworkContact[]> {
      return unwrap<NetworkContact[]>(client.rpc('get_network'));
    },

    /** Onboarded. One contact's profile; the sentence only for met contacts. Others: not_allowed. */
    async getProfile(contactId: Uuid): Promise<ContactProfile> {
      return unwrap<ContactProfile>(client.rpc('get_profile', { p_contact: contactId }));
    },

    /**
     * Onboarded. Remove a contact from my network (fixes F20): my row only, or with `both` theirs
     * too. Nobody is told. Open requests through the two of us close. Not connected: not_allowed.
     */
    async removeConnection(contactId: Uuid, both: boolean): Promise<void> {
      await unwrap<null>(client.rpc('remove_connection', { p_contact: contactId, p_both: both }));
    },

    /** Onboarded. Keyword (and optional tag) search: contacts by name, second hop as counts per mutual. */
    async searchNetwork(input: SearchInput): Promise<SearchResult> {
      return unwrap<SearchResult>(
        client.rpc('search_network', { p_tags: input.tags ?? [], p_text: input.text ?? '' }),
      );
    },

    // -- Introduction requests ----------------------------------------------

    /**
     * Onboarded. Ask a met contact for an introduction. Returns the request id; the same ask
     * again returns the open request. Limits (fixes F24): ask_open, ask_cooldown,
     * ask_open_limit, ask_daily_limit. Draw them first with getAskStatus().
     */
    async createIntroRequest(input: CreateIntroRequestInput): Promise<Uuid> {
      return unwrap<Uuid>(
        client.rpc('create_intro_request', {
          p_mutual: input.mutual_id,
          p_message: input.message,
          p_tags: input.tags ?? [],
        }),
      );
    },

    /** Onboarded. My limits on asking, and the mutuals I may not ask now (fixes F24). */
    async getAskStatus(): Promise<AskStatus> {
      return unwrap<AskStatus>(client.rpc('get_ask_status'));
    },

    /**
     * Onboarded. Up to 20 tags that the people a met contact can introduce me to hold, most
     * common first, for suggested asks (fixes F23). [] when fewer than 2 such people. Not a
     * contact I can ask: not_allowed.
     */
    async getAskTopics(mutualId: Uuid): Promise<string[]> {
      return unwrap<string[]>(client.rpc('get_ask_topics', { p_mutual: mutualId }));
    },

    /**
     * The requester, while the request reads Waiting to them (fixes F25). It closes for
     * everyone and reads like any other ending. After an accept, or once closed: not_allowed.
     */
    async cancelIntroRequest(requestId: Uuid): Promise<void> {
      await unwrap<null>(client.rpc('cancel_intro_request', { p_request: requestId }));
    },

    /** The request's mutual, while it waits for them. Their contacts who may be introduced. */
    async getVouchCandidates(requestId: Uuid): Promise<VouchCandidate[]> {
      return unwrap<VouchCandidate[]>(client.rpc('get_vouch_candidates', { p_request: requestId }));
    },

    /** The request's mutual, while it waits for them. Vouch for the requester to 1 to 3 contacts, each with a note. All or nothing. */
    async submitVouch(input: SubmitVouchInput): Promise<void> {
      await unwrap<null>(
        client.rpc('submit_vouch', {
          p_request: input.request_id,
          p_targets: input.targets.map((t) => ({ target: t.target_id, note: t.note })),
        }),
      );
    },

    /** The request's mutual, while it waits for them. Pass: the request closes. */
    async passOnRequest(requestId: Uuid): Promise<void> {
      await unwrap<null>(client.rpc('pass_on_request', { p_request: requestId }));
    },

    /** A target, while their introduction waits for them. Accept returns the group chat id; ignore returns null. */
    async respondToIntro(requestId: Uuid, accept: boolean): Promise<{ conversation_id: Uuid | null }> {
      return unwrap<{ conversation_id: Uuid | null }>(
        client.rpc('respond_to_intro', { p_request: requestId, p_accept: accept }),
      );
    },

    /**
     * Onboarded. My open requests in every role, and finished ones for 7 days, masked for my
     * role. Sorted by the server (fixes F27): needs my answer, waiting, accepted, closed; newest
     * activity first inside each group. Keep this order.
     */
    async getInbox(): Promise<InboxRequest[]> {
      return unwrap<InboxRequest[]>(client.rpc('get_inbox'));
    },

    /** Onboarded. Requests that finished more than 7 days ago, masked the same way, newest asked first (at most 200). */
    async getPastRequests(): Promise<InboxRequest[]> {
      return unwrap<InboxRequest[]>(client.rpc('get_past_requests'));
    },

    // -- Chats --------------------------------------------------------------

    /** Onboarded. My direct chat with a contact (met or introduced), created if missing. Returns its id. */
    async openDirectChat(contactId: Uuid): Promise<Uuid> {
      return unwrap<Uuid>(client.rpc('open_direct_chat', { p_contact: contactId }));
    },

    /** Onboarded. The Chats list: members, last message, unread and muted, newest first. */
    async getChats(): Promise<ChatListItem[]> {
      return unwrap<ChatListItem[]>(client.rpc('get_chats'));
    },

    /** A member. The chat screen: members with roles and read_at, and my own state. */
    async getChat(conversationId: Uuid): Promise<ChatDetail> {
      return unwrap<ChatDetail>(client.rpc('get_chat', { p_conversation: conversationId }));
    },

    /**
     * A current member of a direct chat (fixes F14). Hides its messages so far from me only; a
     * new message brings the chat back. Group chats: not_allowed (use leaveConversation).
     */
    async deleteConversation(conversationId: Uuid): Promise<void> {
      await unwrap<null>(client.rpc('delete_conversation', { p_conversation: conversationId }));
    },

    /** A member. Messages newest first (for an inverted list). (Direct read.) */
    async listMessages(conversationId: Uuid, options: ListMessagesOptions = {}): Promise<Message[]> {
      let query = client
        .from('messages')
        .select(MESSAGE_COLUMNS)
        .eq('conversation_id', conversationId)
        .order('id', { ascending: false })
        .limit(clampLimit(options.limit));
      if (options.before_id !== undefined) query = query.lt('id', options.before_id);
      return unwrap<Message[]>(query);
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
        return await unwrap<Message>(insert);
      } catch (error) {
        const cause = isApiError(error) ? (error.cause as ErrorLike | undefined) : undefined;
        if (input.client_id && cause?.code === '23505') {
          const me = await myUserId();
          return unwrap<Message>(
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
      await unwrap<null>(client.rpc('mark_read', { p_conversation: conversationId }));
    },

    /** A current member. Mute or unmute a chat for me. */
    async setMuted(conversationId: Uuid, muted: boolean): Promise<void> {
      await unwrap<null>(client.rpc('set_muted', { p_conversation: conversationId, p_muted: muted }));
    },

    /** A current member of a group (intro) chat. Leaves for good; posts "<name> left". */
    async leaveConversation(conversationId: Uuid): Promise<void> {
      await unwrap<null>(client.rpc('leave_conversation', { p_conversation: conversationId }));
    },

    // -- Notifications --------------------------------------------------------

    /** Signed in. My notifications, oldest first (after_id for catching up; else the latest). (Direct read.) */
    async listNotifications(options: ListNotificationsOptions = {}): Promise<AppNotification[]> {
      const limit = clampLimit(options.limit);
      if (options.after_id !== undefined) {
        return unwrap<AppNotification[]>(
          client
            .from('notifications')
            .select(NOTIFICATION_COLUMNS)
            .gt('id', options.after_id)
            .order('id', { ascending: true })
            .limit(limit),
        );
      }
      const latest = await unwrap<AppNotification[]>(
        client
          .from('notifications')
          .select(NOTIFICATION_COLUMNS)
          .order('id', { ascending: false })
          .limit(limit),
      );
      return latest.reverse();
    },

    // -- Safety ---------------------------------------------------------------

    /** Onboarded. Block someone, silently. They are never told. At most 10 calls per 24 hours (then rate_limited). */
    async blockUser(userId: Uuid): Promise<void> {
      await unwrap<null>(client.rpc('block_user', { p_user: userId }));
    },

    /** Onboarded. Remove my block. Connections are not restored, and nothing sent during the block comes back. */
    async unblockUser(userId: Uuid): Promise<void> {
      await unwrap<null>(client.rpc('unblock_user', { p_user: userId }));
    },

    /** Onboarded. People I blocked, for Your profile. */
    async getBlocked(): Promise<BlockedPerson[]> {
      return unwrap<BlockedPerson[]>(client.rpc('get_blocked'));
    },

    /** Onboarded. Report someone to the meshfolk team (20 per hour). "Also block" is a separate blockUser(). */
    async reportUser(input: ReportInput): Promise<void> {
      await unwrap<null>(
        client.rpc('report_user', {
          p_user: input.user_id,
          p_reason: input.reason,
          p_note: input.note,
        }),
      );
    },

    // -- First-time tips (build 1) ---------------------------------------------
    // The app no longer calls these: the guided tour replaced the tips (fixes F17). Kept
    // while build 1 is in use; tests/backend covers them.

    /** Signed in. The tips I already closed, on any device. */
    async getTips(): Promise<TipId[]> {
      return unwrap<TipId[]>(client.rpc('get_tips'));
    },

    /** Signed in. Closes these tips (build 1 passed one, or all three). Returns the closed set. */
    async dismissTips(tips: TipId[]): Promise<TipId[]> {
      return unwrap<TipId[]>(client.rpc('dismiss_tips', { p_tips: tips }));
    },

    // -- AI (Edge Function `ai`) -----------------------------------------------

    ai: {
      /** Signed in. 3 to 6 tags from my one sentence (at most 120 characters). */
      tagsFromBio(sentence: string): Promise<AiResult<string[]>> {
        return invokeAi({ action: 'tags_from_bio', sentence }, pickTags);
      },
      /**
       * Signed in (no profile needed). A spoken sentence (at most 1,000 characters) tidied to
       * one sentence of at most 120, with up to 6 tags (fixes F5).
       */
      bioFromSpeech(transcript: string): Promise<AiResult<BioFromSpeech>> {
        return invokeAi({ action: 'bio_from_speech', transcript }, pickBio);
      },
      /** Signed in. The tags in my two hop network that fit the ask. Use them in searchNetwork({ tags }). */
      tagsFromAsk(ask: string): Promise<AiResult<string[]>> {
        return invokeAi({ action: 'tags_from_ask', ask }, pickTags);
      },
      /** Signed in. A two sentence request to the mutual. Editable; never sent without a tap. */
      draftIntro(input: DraftIntroInput): Promise<AiResult<string>> {
        return invokeAi({ action: 'draft_intro', ...input }, pickText);
      },
      /** Signed in. A one line vouch note. Editable; never sent without a tap. */
      draftVouch(input: DraftVouchInput): Promise<AiResult<string>> {
        return invokeAi({ action: 'draft_vouch', ...input }, pickText);
      },
      /** Onboarded. 1 to 3 short asks (60 characters at most) for the Ask popup's chips (fixes F23). */
      suggestAsks(input: SuggestAsksInput): Promise<AiResult<string[]>> {
        return invokeAi({ action: 'suggest_asks', ...input }, pickAsks);
      },
    },

    // -- Realtime -------------------------------------------------------------

    realtime: {
      /** Signed in. Calls back for each new notification of mine. Resolves once listening. */
      async onNotification(handler: (notification: AppNotification) => void): Promise<Unsubscribe> {
        const me = await myUserId();
        const channel = client
          .channel(uniqueChannelName('notifications'))
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` },
            (payload: RealtimePostgresInsertPayload<Record<string, unknown>>) =>
              handler(payload.new as unknown as AppNotification),
          );
        await waitForSubscribed(channel);
        return async () => {
          await client.removeChannel(channel);
        };
      },

      /** Signed in. Calls back for each new message I may read (optionally one chat only). Resolves once listening. */
      async onMessage(
        handler: (message: Message) => void,
        options: { conversation_id?: Uuid } = {},
      ): Promise<Unsubscribe> {
        const channel = client.channel(uniqueChannelName('messages')).on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            ...(options.conversation_id ? { filter: `conversation_id=eq.${options.conversation_id}` } : {}),
          },
          (payload: RealtimePostgresInsertPayload<Record<string, unknown>>) =>
            handler(payload.new as unknown as Message),
        );
        await waitForSubscribed(channel);
        return async () => {
          await client.removeChannel(channel);
        };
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
        const { data } = await client.auth.getSession();
        const session = data.session;
        if (!session) throw new ApiError('unauthenticated');
        const me = session.user.id;
        await client.realtime.setAuth(session.access_token);

        // Who is typing now: id -> timer that drops them after TYPING_EXPIRES_MS of silence.
        const typers = new Map<Uuid, ReturnType<typeof setTimeout>>();
        const report = () => handlers.onTyping?.([...typers.keys()]);
        const forget = (id: Uuid) => {
          const timer = typers.get(id);
          if (timer !== undefined) clearTimeout(timer);
          typers.delete(id);
        };

        const channel = client.channel(conversationTopic(conversationId, me), {
          config: { private: true },
        });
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
            await unwrap<null>(client.rpc('set_typing', { p_conversation: conversationId, p_typing: typing }));
          },
          async leave() {
            [...typers.keys()].forEach(forget);
            await client.removeChannel(channel);
          },
        };
      },
    },
  };
}

export type MeshfolkApi = ReturnType<typeof createApi>;
