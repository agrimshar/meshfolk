// The `ai` Edge Function: every action answers its own fields with status 'ok', or 'unavailable'.
import { tags } from './people.ts';
import { firstOf, type Infer, list, object, oneOf, type Schema, text } from './schema.ts';

const ok = oneOf('ok');
const unavailable = object({ status: oneOf('unavailable') });

export const aiTags = firstOf(object({ status: ok, tags }), unavailable);
export const aiText = firstOf(object({ status: ok, text }), unavailable);
export const aiBio = firstOf(object({ status: ok, bio: text, tags }), unavailable);
export const aiAsks = firstOf(object({ status: ok, asks: list(text) }), unavailable);

/**
 * AI never blocks the app. 'unavailable' covers a person who has not said yes to AI (for
 * draftVouch: or whoever wrote the ask), no key,
 * timeout (4 s), a bad or refused model answer, network failure, and too many calls (60 an hour,
 * 20 for an account's first day): keep the keyword results and the plain text field.
 */
export type AiResult<T> = { status: 'ok'; data: T } | { status: 'unavailable' };

/** An AiResult as the query cache saves it. */
export function aiResultOf<T>(data: Schema<T>): Schema<AiResult<T>> {
  return firstOf(object({ status: ok, data }), unavailable);
}

export const bioFromSpeech = object({ bio: text, tags });
/** bio_from_speech: the spoken sentence, tidied, and its tags (stored form). */
export type BioFromSpeech = Infer<typeof bioFromSpeech>;

/** For the two actions onboarding uses before my profile, which keeps the choice, exists. */
export interface AiConsent {
  /** I said yes to AI in onboarding. With a profile, only its ai_enabled counts. */
  consent?: boolean;
}

/** suggest_asks (fixes F23): what to ask a mutual for. */
export interface SuggestAsksInput {
  /** The mutual's first name. */
  mutual_first_name: string;
  /** getAskTopics(mutual): 1 to 20 tags. With none, do not call; show no chips. */
  tags: string[];
  /** My own one sentence, if I wrote one. */
  sentence?: string;
}

export interface DraftIntroInput {
  ask: string;
  mutual_first_name: string;
}

export interface DraftVouchInput {
  /** The request's message, unchanged. The server finds who wrote it: without their yes to AI too, 'unavailable'. */
  ask: string;
  requester_first_name: string;
  target_first_name: string;
}
