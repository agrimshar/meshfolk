import {
  aiAsks,
  aiBio,
  type AiResult,
  aiTags,
  aiText,
  type AiConsent,
  type BioFromSpeech,
  type DraftIntroInput,
  type DraftVouchInput,
  type SuggestAsksInput,
} from '../contract/ai.ts';
import type { Schema } from '../contract/schema.ts';
import { type ApiContext, ApiError, check } from './context.ts';

/**
 * The `ai` Edge Function: api.ai. Anything but a good answer is 'unavailable', and so is every
 * call before I said yes to AI (ai_enabled on my profile; `consent` before it exists).
 */
export function aiApi({ client }: ApiContext) {
  async function invoke<Ok extends { status: 'ok' }, T>(
    action: string,
    schema: Schema<Ok | { status: 'unavailable' }>,
    input: object,
    pick: (answer: Ok) => T,
    signal?: AbortSignal,
  ): Promise<AiResult<T>> {
    let result: { data: unknown; error: unknown };
    try {
      // The function gives the model 4 s; 6 s here covers the hop and a cold start, so the
      // app always falls back to keywords quickly.
      result = await client.functions.invoke('ai', { body: { action, ...input }, timeout: 6000, signal });
    } catch {
      return { status: 'unavailable' };
    }
    if (result.error) {
      const response = (result.error as { context?: { status?: number } }).context;
      if (response?.status === 401) throw new ApiError('unauthenticated', { cause: result.error });
      if (response?.status === 400) throw new ApiError('invalid_input', { cause: result.error });
      return { status: 'unavailable' };
    }
    // Nothing needs an AI answer, so one that does not fit is never passed on.
    const { value, fits } = check(`ai.${action}`, schema, result.data);
    return fits && value.status === 'ok' ? { status: 'ok', data: pick(value) } : { status: 'unavailable' };
  }

  return {
    /** Signed in (no profile needed, with `consent`). 3 to 6 tags from my one sentence (at most 120 characters). */
    tagsFromBio(sentence: string, { consent }: AiConsent = {}): Promise<AiResult<string[]>> {
      return invoke('tags_from_bio', aiTags, { sentence, p_consent: consent }, (a) => a.tags);
    },
    /**
     * Signed in (no profile needed, with `consent`). A spoken sentence (at most 1,000 characters)
     * tidied to one sentence of at most 120, with up to 6 tags (fixes F5).
     */
    bioFromSpeech(transcript: string, { consent }: AiConsent = {}): Promise<AiResult<BioFromSpeech>> {
      return invoke('bio_from_speech', aiBio, { transcript, p_consent: consent }, ({ bio, tags }) => ({ bio, tags }));
    },
    /**
     * Onboarded. Up to 5 tags in my two hop network that fit the ask. Use them in searchNetwork({ tags }).
     * `signal` drops a question nobody waits for any more.
     */
    tagsFromAsk(ask: string, { signal }: { signal?: AbortSignal } = {}): Promise<AiResult<string[]>> {
      return invoke('tags_from_ask', aiTags, { ask }, (a) => a.tags, signal);
    },
    /** Onboarded. A two sentence request to the mutual. Editable; never sent without a tap. */
    draftIntro(input: DraftIntroInput): Promise<AiResult<string>> {
      return invoke('draft_intro', aiText, input, (a) => a.text);
    },
    /**
     * Onboarded. A one line vouch note. Editable; never sent without a tap. `ask` is the request's
     * message, unchanged: it is someone else's words, so they must have said yes to AI too.
     */
    draftVouch(input: DraftVouchInput): Promise<AiResult<string>> {
      return invoke('draft_vouch', aiText, input, (a) => a.text);
    },
    /** Onboarded. 1 to 3 short asks (60 characters at most) for the Ask popup's chips (fixes F23). */
    suggestAsks(input: SuggestAsksInput): Promise<AiResult<string[]>> {
      return invoke('suggest_asks', aiAsks, input, (a) => a.asks);
    },
  };
}
