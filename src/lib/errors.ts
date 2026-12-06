// The one place that turns a failure into words on a screen.
//
// Every hook that can fail exposes `error: string | null` (or a ShownError for popups with a
// title) built here, so a screen never looks at an error code. The words come from the
// frames where a frame draws the failure ("That code has expired", "Not sent. Tap to try
// again.", the offline banner). Where no frame exists the line is decided here and kept plain.
//
// Security requirement 11: nothing here may say whether a person, code, request or block
// exists. `not_allowed` covers missing, expired, answered, blocked and not connected, and each
// context has exactly one sentence for all of them.
import { isApiError } from './api';
import type { ApiErrorCode } from './api.types';

export type ErrorContext =
  /** Redeeming a scanned code or a /c/<token> link. */
  | 'scan'
  /** Making my own code on Meet. */
  | 'code'
  /** Vouch, Pass, Accept, Ignore, Cancel request. */
  | 'answer'
  /** Send to Sam (create an introduction request). */
  | 'ask'
  /** A chat message. */
  | 'message'
  /** Opening a chat, muting, leaving, Delete chat. */
  | 'chat'
  /** Loading a contact's profile, Remove from network. */
  | 'person'
  /** First name (onboarding). */
  | 'name'
  /** The one sentence. */
  | 'sentence'
  /** Adding or removing a tag, changing the avatar. */
  | 'profile'
  | 'report'
  | 'block'
  /** Delete account (needs the server; never queued). */
  | 'account'
  /** Loading a list (inbox, chats, network, search). */
  | 'load';

export type ShownError = {
  /** A popup title where the frame has one ("That code has expired"); else null. */
  title: string | null;
  message: string;
};

export const OFFLINE_LINE = "You're offline. Try again when you're back.";
export const GENERIC_LINE = 'Something went wrong. Try again.';
/** The offline banner (frame 50), word for word. */
export const OFFLINE_BANNER = "You're offline. Your answers send when you're back.";
/** Under a message that failed (frame 49), word for word. */
export const NOT_SENT_LINE = 'Not sent. Tap to try again.';
/** An answer to a request that closed meanwhile (pass, ignore, block, expiry, another device). */
export const REQUEST_CLOSED_LINE = 'This request has closed.';
export const CODE_EXPIRED = {
  title: 'That code has expired',
  message: 'Codes change every minute. Ask them to open Meet again, then scan the new one.',
} as const;

/** The ApiError code of anything thrown; 'unknown' for non-API errors. */
export function errorCode(error: unknown): ApiErrorCode {
  if (isApiError(error)) return error.code;
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (
      code === 'unauthenticated' ||
      code === 'needs_profile' ||
      code === 'invalid_input' ||
      code === 'rate_limited' ||
      code === 'not_allowed' ||
      code === 'ask_open' ||
      code === 'ask_cooldown' ||
      code === 'ask_open_limit' ||
      code === 'ask_daily_limit' ||
      code === 'network'
    ) {
      return code;
    }
  }
  return 'unknown';
}

/** True when trying again later could work (the call never reached the server, or the server failed). */
export function isRetryable(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'network' || code === 'unknown';
}

const NOT_ALLOWED: Record<ErrorContext, ShownError> = {
  scan: CODE_EXPIRED,
  code: { title: null, message: "Can't make a new code right now. Try again." },
  answer: { title: null, message: REQUEST_CLOSED_LINE },
  ask: { title: null, message: "This request didn't go through." },
  message: { title: null, message: NOT_SENT_LINE },
  chat: { title: null, message: "This chat isn't available." },
  person: { title: null, message: "This person isn't in your network." },
  name: { title: null, message: GENERIC_LINE },
  sentence: { title: null, message: GENERIC_LINE },
  profile: { title: null, message: GENERIC_LINE },
  report: { title: null, message: GENERIC_LINE },
  block: { title: null, message: GENERIC_LINE },
  account: { title: null, message: GENERIC_LINE },
  load: { title: null, message: GENERIC_LINE },
};

const RATE_LIMITED: Partial<Record<ErrorContext, string>> = {
  report: "You've sent a lot of reports this hour. Try again later.",
  // block_user: 10 a day per person, a repeat block of the same person included. About my
  // own blocks only: never a word about the other person.
  block: 'Too many blocks today. Try again later.',
  // F21: create_qr_token allows 90 codes an hour. Meet tries once more after 60 s.
  code: 'Too many new codes. Your next one is ready in a minute.',
  message: NOT_SENT_LINE,
};

// create_intro_request's four limits (fixes F24). About my own asks only, so each can be
// specific. The last two are the frames' lines word for word.
const ASK_LIMIT: Record<'ask_open' | 'ask_cooldown' | 'ask_open_limit' | 'ask_daily_limit', string> = {
  ask_open: 'You already asked. Your request is still waiting.',
  ask_cooldown: 'You can ask again 12 hours after your last request.',
  ask_open_limit: 'You have 5 open requests. Cancel one to ask again.',
  ask_daily_limit: "You've reached today's limit. Try again tomorrow.",
};

const INVALID_INPUT: Partial<Record<ErrorContext, string>> = {
  name: 'First name only, up to 40 characters.',
  sentence: 'Keep it to one sentence, up to 120 characters.',
  profile: 'Tags can be up to 30 characters, and 12 in all.',
  ask: 'Keep your message under 500 characters.',
  answer: 'Keep your note under 500 characters.',
  report: 'Keep the note under 500 characters.',
  message: NOT_SENT_LINE,
  // A malformed code reads as an expired one: it is not a code that works.
  scan: CODE_EXPIRED.message,
};

/** What a screen shows for a failure in this context. */
export function describeError(error: unknown, context: ErrorContext): ShownError {
  const code = errorCode(error);
  // A message failure is always the frame's one line, whatever the cause (frame 49).
  if (context === 'message') return { title: null, message: NOT_SENT_LINE };
  switch (code) {
    case 'not_allowed':
      return NOT_ALLOWED[context];
    case 'network':
      return { title: null, message: OFFLINE_LINE };
    case 'rate_limited':
      return { title: null, message: RATE_LIMITED[context] ?? 'Too many tries. Try again later.' };
    case 'ask_open':
    case 'ask_cooldown':
    case 'ask_open_limit':
    case 'ask_daily_limit':
      return { title: null, message: ASK_LIMIT[code] };
    case 'invalid_input':
      if (context === 'scan') return CODE_EXPIRED;
      return { title: null, message: INVALID_INPUT[context] ?? GENERIC_LINE };
    default:
      return { title: null, message: GENERIC_LINE };
  }
}

/** describeError(...).message, for hooks that show one line. */
export function errorText(error: unknown, context: ErrorContext): string {
  return describeError(error, context).message;
}
