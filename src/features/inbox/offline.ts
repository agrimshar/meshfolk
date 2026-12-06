// Queued answers: Vouch, Pass, Accept, Ignore (handoff: "Answers and messages queue and send
// on reconnect"). Imported once by src/lib/offline.ts.
import type { SubmitVouchInput, Uuid } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { offlineKeys, registerOfflineMutation } from '@/lib/offlineQueue';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';

/** 1 to 3 people, each with a note (fixes F26). */
export type VouchVariables = SubmitVouchInput;
export type PassVariables = { request_id: Uuid };
export type RespondVariables = { request_id: Uuid; accept: boolean };

// After an Accept the target has a new group chat and a new introduced contact (the same
// lists the intro_accepted notification refreshes for the other two, src/lib/realtime.ts).
function refreshRequests(alsoChats: boolean) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
  void queryClient.invalidateQueries({ queryKey: queryKeys.pastRequests });
  if (alsoChats) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.network });
    void queryClient.invalidateQueries({ queryKey: queryKeys.searchAll });
  }
}

registerOfflineMutation<void, VouchVariables>(offlineKeys.submitVouch, (v) => api.submitVouch(v), {
  onSettled: () => refreshRequests(false),
  // A refused vouch can mean the chosen person is gone (blocked, or their account deleted):
  // the list to pick from loads again without them. Not after a vouch that went through: the
  // request no longer waits for one, so the server refuses its list (a 400). The Inbox card
  // that reads the list leaves when the refreshed Inbox arrives; the cached list is left as it
  // is (removing it while that card still watches it would fetch it again).
  onError: (_error, v) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.vouchCandidates(v.request_id) });
  },
});

registerOfflineMutation<void, PassVariables>(offlineKeys.passOnRequest, (v) => api.passOnRequest(v.request_id), {
  onSettled: () => refreshRequests(false),
});

registerOfflineMutation<{ conversation_id: Uuid | null }, RespondVariables>(
  offlineKeys.respondToIntro,
  (v) => api.respondToIntro(v.request_id, v.accept),
  { onSettled: (_data, _error, v) => refreshRequests(v.accept) },
);
