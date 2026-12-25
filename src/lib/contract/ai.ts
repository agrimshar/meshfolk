// The `ai` Edge Function: every action answers its own fields with status 'ok', or 'unavailable'.
import { tags } from './people.ts';
import { firstOf, type Infer, object, oneOf, text } from './schema.ts';

const ok = oneOf('ok');
const unavailable = object({ status: oneOf('unavailable') });

export const aiTags = firstOf(object({ status: ok, tags }), unavailable);
export const aiText = firstOf(object({ status: ok, text }), unavailable);
export const aiBio = firstOf(object({ status: ok, bio: text, tags }), unavailable);

/**
 * AI never blocks the app. 'unavailable' covers a person who has not said yes to AI (for
 * draftVouch: or whoever wrote the ask), no key,
 * timeout (4 s), a bad or refused model answer, network failure, and too many calls (60 an hour,
 * 20 for an account's first day): keep the keyword results and the plain text field.
 */
export type AiResult<T> = { status: 'ok'; data: T } | { status: 'unavailable' };

export const bioFromSpeech = object({ bio: text, tags });
/** bio_from_speech: the spoken sentence, tidied, and its tags (stored form). */
export type BioFromSpeech = Infer<typeof bioFromSpeech>;

/** For the two actions onboarding uses before my profile, which keeps the choice, exists. */
export interface AiConsent {
  /** I said yes to AI in onboarding. With a profile, only its ai_enabled counts. */
  consent?: boolean;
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
