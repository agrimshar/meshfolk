// Tag suggestions from a sentence: AI first (tags_from_bio, capped at 4 s), the local word
// list (src/lib/tagSuggest.ts) as the fallback. Shared by onboarding step 3 and "Add a tag".
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { aiStaleTime, withAiCap } from '@/lib/ai';
import { api } from '@/lib/backend';
import { tidy } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import { cleanTags } from '@/lib/tags';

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

export function useBioTags(sentence: string, enabled = true): { ai: string[] | null; pending: boolean } {
  const ok = enabled && tidy(sentence).length >= MIN_SENTENCE;
  const q = useQuery({ ...bioTagsOptions(sentence), enabled: ok });
  const ai = q.data?.status === 'ok' && q.data.data.length > 0 ? cleanTags(q.data.data) : null;
  return { ai, pending: ok && q.isFetching };
}
