// My private line about someone, queued: it saves without a network, one item per person, and it
// is never too late to send. Imported once by src/lib/offline.ts.
import type { ContactProfile, NetworkContact, Uuid, VouchCandidate } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode } from '@/lib/errors';
import { discardQueued, offlineKeys, registerOfflineMutation } from '@/lib/offlineQueue';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';

/** body '' takes the line away. */
export type SetNoteVariables = { contact_id: Uuid; body: string };

registerOfflineMutation<string | null, SetNoteVariables>(offlineKeys.setNote, (v) => api.setNote(v.contact_id, v.body), {
  waitDays: Infinity,
  retries: Infinity,
  onSuccess: (note, { contact_id }) => {
    const write = <T extends { id: Uuid }>(list: T[] | undefined) => list?.map((p) => (p.id === contact_id ? { ...p, note } : p));
    queryClient.setQueryData<NetworkContact[]>(queryKeys.network, write);
    queryClient.setQueriesData<VouchCandidate[]>({ queryKey: queryKeys.vouchCandidatesAll }, write);
    queryClient.setQueryData<ContactProfile>(queryKeys.profile(contact_id), (p) => p && { ...p, note });
    // A list that was on its way while this saved may still carry the old line.
    void queryClient.invalidateQueries({ queryKey: queryKeys.network });
    void queryClient.invalidateQueries({ queryKey: queryKeys.profile(contact_id), exact: true });
  },
  onError: (error, { contact_id }) => {
    if (errorCode(error) !== 'not_allowed') return;
    // They are not in my network any more, and the line went with them.
    setTimeout(() => discardQueued(queryClient, offlineKeys.setNote, (v) => v.contact_id === contact_id), 0);
    void queryClient.invalidateQueries({ queryKey: queryKeys.network });
    void queryClient.invalidateQueries({ queryKey: queryKeys.profile(contact_id), exact: true });
  },
});
