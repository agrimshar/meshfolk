// Meshfolk backend contract: the shapes createApi() (src/lib/api.ts) returns and takes.
// Data fields are snake_case, exactly as the server sends them. Times are ISO 8601 strings.
// Tags are lowercase ("angel-investing"); show them in sentence case ("Angel investing").
//
// This file is types only. Each shape, with what its fields mean, is written once in
// src/lib/contract/<domain>.ts as a schema the api checks every answer against.

export type { IsoDateTime, Uuid } from './contract/schema.ts';
export type { ConnectionKind, Person } from './contract/people.ts';
export type { MyProfile, TipId, UpdateProfileInput } from './contract/profile.ts';
export type {
  AskToConnectResult,
  BumpProposal,
  BumpResult,
  ConnectedContact,
  LinkAsk,
  LinkAskAnswer,
  LinkClaim,
  MyLinkAsk,
  QrToken,
  RedeemOutcome,
  RedeemResult,
} from './contract/connect.ts';
export type { StoryFact } from './contract/memory.ts';
export type {
  InboxIntroduction,
  IntroduceTwoInput,
  IntroductionAnswer,
  Introductions,
  IntroductionThread,
  MadeIntroduction,
  OpenThanks,
  ThanksSent,
} from './contract/introduce.ts';
export type { KeepAskInput, KeptAsk, NextStep, NextStepKind } from './contract/nextStep.ts';
export type {
  ContactProfile,
  DirectMatch,
  IntroducedProfile,
  MetProfile,
  NetworkContact,
  SearchInput,
  SearchResult,
  ThroughMatch,
} from './contract/network.ts';
export type {
  AskMutualStatus,
  AskStatus,
  CreateIntroRequestInput,
  HelpAnswer,
  HelpDirectlyInput,
  InboxRequest,
  InboxTarget,
  IntroAnswer,
  RequestOutcome,
  RequestRole,
  RequestStatus,
  SubmitVouchInput,
  VouchCandidate,
  VouchTarget,
} from './contract/requests.ts';
export type {
  ChatDetail,
  ChatListItem,
  ChatListMember,
  ChatMember,
  ConversationKind,
  LastMessage,
  ListChatsOptions,
  ListMessagesOptions,
  MemberRole,
  Message,
  MessageKind,
  SendMessageInput,
} from './contract/chats.ts';
export type {
  AppNotification,
  ListNotificationsOptions,
  NotificationKind,
  NotificationSettings,
  PushPlatform,
} from './contract/notifications.ts';
export type { BlockedPerson, ReportInput, ReportLinkAskInput, ReportMessageInput, ReportReason } from './contract/safety.ts';
export type { MyData } from './contract/export.ts';
export type { ListVersions, Versions } from './contract/versions.ts';
export type { AiConsent, AiResult, BioFromSpeech, DraftIntroInput, DraftVouchInput, SuggestAsksInput } from './contract/ai.ts';
export type { ConversationChannel, ConversationChannelHandlers, LiveStatus, Unsubscribe } from './contract/realtime.ts';

/**
 * Every failed call throws an ApiError with one of these codes. They are generic on purpose:
 * none says whether a person, token, request or block exists.
 * - unauthenticated: no session, it expired, or its account was deleted. Sign in again.
 * - needs_profile:   signed in but onboarding is not finished (no profile row yet).
 * - account_suspended: staff suspended my account. Every call but deleteAccount answers this.
 * - invalid_input:   the caller's own input broke a size or format limit.
 * - rate_limited:    too many requests, messages, reports or live QR codes; try later.
 * - not_allowed:     not possible: missing, not yours, already answered, expired, blocked or
 *                    not connected. Pick the words from the screen (for a scan: "That code has
 *                    expired"; for a request: "This request has closed").
 * - too_late:        my answer to a request that did reach me came after it was over: its time ran
 *                    out, or someone ended it (never says which).
 * - text_not_allowed: the server's word filter refused what I wrote. Only I am told.
 * - network:         the call did not reach the server (offline). Queue and retry.
 * - too_old:         made on the device: a queued action waited too long, so it was not sent
 *                    (src/lib/savedQueue.ts).
 * - refused:         any other 4xx, such as a code from a newer server. Never retried.
 * - unknown:         the server failed (5xx, 408, 429). Retried; then a generic failure.
 * - names_the_other: introduceTwo only: a line holds the other person's name.
 * The four ask limits (createIntroRequest; all but ask_cooldown also introduceTwo, about my own
 * introductions; never about the other person):
 * - ask_open:        I already have an open request to this person.
 * - ask_cooldown:    I asked this person less than 12 hours ago.
 * - ask_open_limit:  I have 5 open requests. keepAsk: I keep 5 asks.
 * - ask_daily_limit: I made 10 requests in the last 24 hours.
 */
export type ApiErrorCode =
  | 'unauthenticated'
  | 'needs_profile'
  | 'account_suspended'
  | 'invalid_input'
  | 'rate_limited'
  | 'not_allowed'
  | 'too_late'
  | 'text_not_allowed'
  | 'ask_open'
  | 'ask_cooldown'
  | 'ask_open_limit'
  | 'ask_daily_limit'
  | 'names_the_other'
  | 'too_old'
  | 'refused'
  | 'network'
  | 'unknown';
