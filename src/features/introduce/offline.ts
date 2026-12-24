// My yes or "Not now" to someone who wants to introduce me. It waits for the network on the phone,
// as every answer does. Imported once by src/lib/offline.ts.
import type { InboxIntroduction, IntroductionAnswer, Uuid } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { offlineKeys, registerOfflineMutation } from '@/lib/offlineQueue';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';

/** `request_id` is the introduction: named as in every other answer, so the queue and the Inbox read it alike. */
export type OfferAnswerVariables = { request_id: Uuid; accept: boolean };

const refresh = (queryKey: readonly unknown[]) => queryClient.invalidateQueries({ queryKey });

registerOfflineMutation<IntroductionAnswer, OfferAnswerVariables>(
  offlineKeys.answerIntroduction,
  (v) => api.answerIntroduction(v.request_id, v.accept),
  {
    onSuccess: async (data, v) => {
      if (data.status === 'opened') {
        // The list says who it is, and the chat that it is news: the moment waits for both, and the
        // button spins until then.
        await Promise.all([refresh(queryKeys.inboxIntroductions), refresh(queryKeys.chats)]);
        // What a new contact changes, as after intro_opened (src/lib/realtime/introductions.ts).
        for (const key of [queryKeys.introductions, queryKeys.openThanks, queryKeys.network, queryKeys.searchAll, queryKeys.storyAll]) void refresh(key);
        return;
      }
      queryClient.setQueryData<InboxIntroduction[]>(queryKeys.inboxIntroductions, (list) =>
        list?.map((o) => (o.id === v.request_id ? { ...o, status: data.status, answer: v.accept ? 'yes' : 'no' } : o)),
      );
      void refresh(queryKeys.inboxIntroductions);
    },
    // Closed, or answered on another phone.
    onError: () => void refresh(queryKeys.inboxIntroductions),
  },
);
