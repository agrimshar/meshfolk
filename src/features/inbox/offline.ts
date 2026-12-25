// Queued answers: introduce someone, I can help, Pass, yes and "Not now". They wait for the
// network on the phone. Imported once by src/lib/offline.ts.
import type { HelpAnswer, InboxRequest, SubmitVouchInput, Uuid } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { offlineKeys, registerOfflineMutation } from '@/lib/offlineQueue';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';

import { applyAnswer, type GivenAnswer } from './applyAnswer';
import type { PersonVM } from './model';

/** 1 to 3 people, each with a note. `people` stays on the phone: their faces, while it waits. */
export type VouchVariables = SubmitVouchInput & { people?: PersonVM[] };
export type HelpVariables = { request_id: Uuid; note?: string };
export type PassVariables = { request_id: Uuid };
export type RespondVariables = { request_id: Uuid; accept: boolean };

// The list in memory takes the answer at once (applyAnswer), then everything it touches is read
// again. After a yes there is a new chat and a new introduced contact (the same lists the
// notifications refresh for the other two, src/lib/realtime/introductions.ts).
function answered(requestId: Uuid, answer: GivenAnswer) {
  queryClient.setQueryData<InboxRequest[]>(queryKeys.inbox, (list) => (list ? applyAnswer(list, requestId, answer) : list));
}

function refreshRequests(alsoChats: boolean) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
  void queryClient.invalidateQueries({ queryKey: queryKeys.pastRequests });
  if (alsoChats) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.network });
    void queryClient.invalidateQueries({ queryKey: queryKeys.searchAll });
  }
}

registerOfflineMutation<void, VouchVariables>(
  offlineKeys.submitVouch,
  ({ request_id, targets }) => api.submitVouch({ request_id, targets }),
  {
    onSuccess: (_data, v) => {
      const notes = new Map(v.targets.map((t) => [t.target_id, t.note]));
      answered(v.request_id, { kind: 'introduce', people: v.people ?? [], notes, at: new Date().toISOString() });
    },
    onSettled: (_data, _error, v) => {
      // Refused, the chosen person may be gone; sent, they may not be picked again. Either way the
      // list to pick from is read anew the next time it opens.
      void queryClient.invalidateQueries({ queryKey: queryKeys.vouchCandidates(v.request_id), refetchType: 'none' });
      refreshRequests(false);
    },
  },
);

registerOfflineMutation<HelpAnswer, HelpVariables>(offlineKeys.helpDirectly, (v) => api.helpDirectly(v), {
  onSuccess: (data, v) => answered(v.request_id, { kind: 'help', conversationId: data.conversation_id }),
  onSettled: () => refreshRequests(true),
});

registerOfflineMutation<void, PassVariables>(offlineKeys.passOnRequest, (v) => api.passOnRequest(v.request_id), {
  onSuccess: (_data, v) => answered(v.request_id, { kind: 'no' }),
  onSettled: () => refreshRequests(false),
});

registerOfflineMutation<{ conversation_id: Uuid | null }, RespondVariables>(
  offlineKeys.respondToIntro,
  (v) => api.respondToIntro(v.request_id, v.accept),
  {
    onSuccess: async (data, v) => {
      // The card gives way to the moment, which needs the new chat (moment/useMoment.ts): it spins until then.
      if (v.accept) await queryClient.invalidateQueries({ queryKey: queryKeys.chats });
      answered(v.request_id, v.accept ? { kind: 'yes', conversationId: data.conversation_id } : { kind: 'no' });
    },
    onSettled: (_data, _error, v) => refreshRequests(v.accept),
  },
);
