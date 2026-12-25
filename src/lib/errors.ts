// The one place that turns a failure into words on a screen.
//
// Every hook that can fail exposes `error: string | null` (or a ShownError for popups with a
// title) built here, so a screen never looks at an error code. The words come from the
// frames where a frame draws the failure ("That code has expired", the offline banner).
// Where no frame exists the line is decided here and kept plain.
//
// Security requirement 11: nothing here may say whether a person, code, request or block
// exists. `not_allowed` covers missing, expired, answered, blocked and not connected, and each
// context has exactly one sentence for all of them.
//
// "Try again" is said only where trying again can help. Every other line says what happened, or
// what to do instead.
import { isApiError } from './api';
import type { ApiErrorCode } from './api.types';
import { report } from './report';

export type ErrorContext =
  /** Redeeming a scanned code or a /c/<token> link. */
  | 'scan'
  /** Making my own code on Meet. */
  | 'code'
  /** Vouch, Pass, Accept, Ignore, Cancel request, yes or no to someone who scanned my code. */
  | 'answer'
  /** Send to Sam (create an introduction request). */
  | 'ask'
  /** Introduce two people. */
  | 'introduce'
  /** The thank-you to whoever introduced me. */
  | 'thank'
  /** Keep looking (keepAsk). */
  | 'keep'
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
  /** Download my data. */
  | 'export'
  /** Searching my network (Network, "Who could help?"). */
  | 'search'
  /** Loading a list (inbox, chats, network). */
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
/** Under a message that failed (49). "Try again" and "Discard" stand beside it as buttons. */
export const NOT_SENT_LINE = 'Not sent.';
/** An answer to a request that closed meanwhile (pass, ignore, block, expiry, another device). */
export const REQUEST_CLOSED_LINE = 'This has closed.';
/** An answer that came after the request was over: it waited offline, or the request ended meanwhile. */
export const ANSWER_TOO_OLD_LINE = "Your answer didn't send in time. This has closed.";
/** The server answered in a way this version does not know, and will again. */
export const REFUSED_LINE = "That didn't go through. Updating the app may help.";
/** Not possible, now or a second time, and there is nothing more to say. */
export const NOT_DONE_LINE = "That didn't go through.";
/** The server's word filter refused what I wrote. Only I am told. */
export const WORDING_LINE = 'Please change the wording and try again.';
/** Staff suspended my account: every call but Delete account answers this. */
export const SUSPENDED_LINE = 'Your account is suspended. You can still sign out or delete it.';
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
      code === 'account_suspended' ||
      code === 'invalid_input' ||
      code === 'rate_limited' ||
      code === 'not_allowed' ||
      code === 'text_not_allowed' ||
      code === 'ask_open' ||
      code === 'ask_cooldown' ||
      code === 'ask_open_limit' ||
      code === 'ask_daily_limit' ||
      code === 'names_the_other' ||
      code === 'too_late' ||
      code === 'too_old' ||
      code === 'refused' ||
      code === 'network' ||
      code === 'unknown'
    ) {
      return code;
    }
  }
  return 'unknown';
}

/**
 * True when trying again later could work: the call never reached the server, or the server
 * failed (5xx, 408, 429). Not for a refusal, and not for a mistake in the app itself (a thrown
 * TypeError), which would only repeat.
 */
export function isRetryable(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'network' || (code === 'unknown' && (error as { code?: unknown } | null)?.code === 'unknown');
}

/** A failure nobody planned for: it belongs in the crash log (src/lib/report.ts). */
export function isUnexpected(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'unknown' || code === 'refused';
}

const NOT_ALLOWED: Record<ErrorContext, ShownError> = {
  scan: CODE_EXPIRED,
  code: { title: null, message: "Can't make a new code right now. Try again." },
  answer: { title: null, message: REQUEST_CLOSED_LINE },
  ask: { title: null, message: "Your ask didn't go through." },
  introduce: { title: null, message: "Your introduction didn't go through." },
  thank: { title: null, message: NOT_DONE_LINE },
  keep: { title: null, message: NOT_DONE_LINE },
  message: { title: null, message: NOT_SENT_LINE },
  chat: { title: null, message: "This chat isn't available." },
  person: { title: null, message: "This person isn't in your network." },
  name: { title: null, message: NOT_DONE_LINE },
  sentence: { title: null, message: NOT_DONE_LINE },
  profile: { title: null, message: NOT_DONE_LINE },
  report: { title: null, message: NOT_DONE_LINE },
  block: { title: null, message: NOT_DONE_LINE },
  account: { title: null, message: NOT_DONE_LINE },
  export: { title: null, message: NOT_DONE_LINE },
  search: { title: null, message: "This isn't available." },
  load: { title: null, message: "This isn't available." },
};

const RATE_LIMITED: Partial<Record<ErrorContext, string>> = {
  report: "You've sent a lot of reports this hour. Try again in an hour.",
  // block_user: 10 strangers a day (whoever I know of is free). About my own blocks only: never a
  // word about the other person.
  block: 'Too many blocks today. Try again tomorrow.',
  // F21: create_qr_token allows 90 codes an hour. Meet tries once more after 60 s.
  code: 'Too many new codes. Your next one is ready in a minute.',
  export: 'You can download your data 5 times a day. Try again tomorrow.',
  // search_network: 120 an hour, 500 a day.
  search: 'That is a lot of searching. Try again in a while.',
  // update_profile: another first name, 3 times in 30 days.
  name: 'You changed your name 3 times in the last 30 days. You can again 30 days after the first of them.',
};

// create_intro_request's four limits (fixes F24). About my own asks only, so each can be
// specific. The last two are the frames' lines word for word.
const ASK_LIMIT: Record<'ask_open' | 'ask_cooldown' | 'ask_open_limit' | 'ask_daily_limit', string> = {
  ask_open: 'You already asked. Your ask is still waiting.',
  ask_cooldown: 'You can ask again 12 hours after your last ask.',
  ask_open_limit: "You're waiting on 5 asks. Stop waiting on one to ask again.",
  ask_daily_limit: "You've reached today's limit. Try again tomorrow.",
};

// introduce_two's limits, about my own introductions only.
const INTRODUCE_LIMIT: typeof ASK_LIMIT = {
  ...ASK_LIMIT,
  ask_open: 'You already introduced these two. It is still waiting.',
  ask_open_limit: 'You have 5 introductions waiting. Make the next one when one of them opens or closes.',
};

// keep_ask's one limit, about my own kept asks only.
const KEEP_LIMIT: typeof ASK_LIMIT = {
  ...ASK_LIMIT,
  ask_open_limit: "You're looking for 5 things already. Stop looking for one to start another.",
};

const LIMITS: Partial<Record<ErrorContext, typeof ASK_LIMIT>> = { introduce: INTRODUCE_LIMIT, keep: KEEP_LIMIT };

const INVALID_INPUT: Partial<Record<ErrorContext, string>> = {
  name: 'First name only, up to 40 characters.',
  sentence: 'Keep it to one sentence, up to 120 characters.',
  profile: 'Tags can be up to 30 characters, and 12 in all.',
  ask: 'Keep your message under 500 characters.',
  introduce: 'Write to both of them, up to 500 characters each.',
  thank: 'Keep your message under 2000 characters.',
  keep: 'Keep your ask under 500 characters.',
  answer: 'Keep your note under 500 characters.',
  report: 'Keep the note under 500 characters.',
  // A malformed code reads as an expired one: it is not a code that works.
  scan: CODE_EXPIRED.message,
};

/** What a screen shows for a failure in this context. */
export function describeError(error: unknown, context: ErrorContext): ShownError {
  const code = errorCode(error);
  // Calls that go through no query or mutation are only seen here. (A plain { code } is a
  // failure that was saved with the queue: written down when it happened.)
  if (error instanceof Error && isUnexpected(error)) report(error, 'action');
  // A message failure is always the same line, so a block reads like any other.
  // Except for two codes that are about me alone, and that no tap can change.
  if (context === 'message' && code !== 'text_not_allowed' && code !== 'account_suspended') {
    return { title: null, message: NOT_SENT_LINE };
  }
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
      return { title: null, message: (LIMITS[context] ?? ASK_LIMIT)[code] };
    case 'names_the_other':
      return { title: null, message: "Leave out the other person's name. They find out when both say yes." };
    case 'invalid_input':
      if (context === 'scan') return CODE_EXPIRED;
      return { title: null, message: INVALID_INPUT[context] ?? NOT_DONE_LINE };
    case 'text_not_allowed':
      return { title: null, message: context === 'message' ? `Not sent. ${WORDING_LINE}` : WORDING_LINE };
    case 'account_suspended':
      return { title: null, message: SUSPENDED_LINE };
    // The gate moves on by itself (to Sign in, to onboarding); this shows for a moment at most.
    case 'unauthenticated':
      return { title: null, message: "You're signed out. Sign in again." };
    case 'needs_profile':
      return { title: null, message: 'Finish setting up your account first.' };
    case 'too_late':
    case 'too_old':
      return { title: null, message: context === 'answer' ? ANSWER_TOO_OLD_LINE : NOT_DONE_LINE };
    case 'refused':
      return { title: null, message: REFUSED_LINE };
    default:
      return { title: null, message: GENERIC_LINE };
  }
}

/** describeError(...).message, for hooks that show one line. */
export function errorText(error: unknown, context: ErrorContext): string {
  return describeError(error, context).message;
}
