// Tag suggestions from a sentence: AI first (tags_from_bio, capped at 4 s), the local word
// list (src/lib/tagSuggest.ts) as the fallback. Shared by onboarding step 3 and "Add a tag".
// Also the sentence's voice step (bioFromSpeech, fixes handoff F5).
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { aiStaleTime, withAiCap } from '@/lib/ai';
import type { AiResult } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { tidy } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { MAX_TRANSCRIPT, cutAtWord } from '@/lib/speech';
import { cleanTags } from '@/lib/tags';

import { MAX_SENTENCE } from './model';

/** The AI needs a few words to work with. */
const MIN_SENTENCE = 3;

function bioTagsOptions(sentence: string) {
  const s = tidy(sentence);
  return {
    queryKey: queryKeys.bioTags(s),
    queryFn: () => withAiCap(() => api.ai.tagsFromBio(s)),
    // A good answer is kept; 'unavailable' is asked again next time.
    staleTime: aiStaleTime,
    retry: false,
  } as const;
}

/** Start the AI early (onboarding: on Continue from step 2) so step 3 often has it at once. */
export function prefetchBioTags(client: QueryClient, sentence: string) {
  if (tidy(sentence).length < MIN_SENTENCE) return;
  void client.prefetchQuery(bioTagsOptions(sentence));
}

/**
 * The tidy step of voice input for your sentence (F5): the spoken words become the sentence.
 * AI first: bio_from_speech, capped at 4 s (withAiCap). Its tags are stored as this
 * sentence's tags_from_bio answer, so the tags step and "Add a tag" show them with no second
 * call. Without the AI (no key, timeout, offline, a bad answer): the words cut to 120
 * characters at a word break; tags_from_bio then runs later, as for a typed sentence.
 * Saves nothing on the server. Never throws.
 */
export async function bioFromSpeech(client: QueryClient, transcript: string): Promise<string> {
  const words = cutAtWord(transcript, MAX_TRANSCRIPT);
  const fallback = cutAtWord(words, MAX_SENTENCE);
  const result = await withAiCap(() => api.ai.bioFromSpeech(words));
  if (result.status !== 'ok') return fallback;
  const bio = cutAtWord(result.data.bio, MAX_SENTENCE);
  if (!bio) return fallback;
  const tags = cleanTags(result.data.tags);
  if (tags.length > 0) {
    const answer: AiResult<string[]> = { status: 'ok', data: tags };
    client.setQueryData(queryKeys.bioTags(tidy(bio)), answer);
  }
  return bio;
}

export function useBioTags(sentence: string, enabled = true): { ai: string[] | null; pending: boolean } {
  const ok = enabled && tidy(sentence).length >= MIN_SENTENCE;
  const q = useQuery({ ...bioTagsOptions(sentence), enabled: ok });
  const ai = q.data?.status === 'ok' && q.data.data.length > 0 ? cleanTags(q.data.data) : null;
  return { ai, pending: ok && q.isFetching };
}
