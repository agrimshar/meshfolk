// Inbox server data and the answers waiting in the offline queue.
import { useMutationState, useQuery, useQueryClient, type Mutation } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { offlineKeys } from '@/lib/offlineQueue';
import { queryKeys } from '@/lib/queryKeys';
import { createStore } from '@/lib/store';

import type { PendingAnswer, PendingAnswers, PersonVM } from './model';

/**
 * "This request has closed." after an open answer closed itself because its request went away
 * (answered on another phone, or over). Shown as the Inbox notice until dismissed.
 */
export const closedNoticeStore = createStore<string | null>(null);

export function useInboxQuery() {
  const { status } = useSession();
  return useQuery({ queryKey: queryKeys.inbox, queryFn: () => api.getInbox(), enabled: status === 'ready' });
}

export function usePastQuery(enabled = true) {
  const { status } = useSession();
  return useQuery({
    queryKey: queryKeys.pastRequests,
    queryFn: () => api.getPastRequests(),
    enabled: enabled && status === 'ready',
  });
}

/** Opening Inbox again within this time asks for nobody twice. The list itself always reads anew. */
const PEOPLE_FRESH_MS = 60_000;

/**
 * The people to pick from, fetched while the card is read: "Introduce someone" opens on the list
 * at once, and also without a network.
 */
export function usePeopleReady(requestId: string | null) {
  const client = useQueryClient();
  useEffect(() => {
    if (!requestId) return;
    void client.prefetchQuery({
      queryKey: queryKeys.vouchCandidates(requestId),
      queryFn: () => api.getVouchCandidates(requestId),
      staleTime: PEOPLE_FRESH_MS,
    });
  }, [client, requestId]);
}

const KIND_OF_KEY: Record<string, PendingAnswer['kind']> = {
  [offlineKeys.submitVouch[1]]: 'vouch',
  [offlineKeys.helpDirectly[1]]: 'help',
  [offlineKeys.passOnRequest[1]]: 'pass',
  [offlineKeys.respondToIntro[1]]: 'accept',
  // Someone introduces me to a person of their choice (features/introduce).
  [offlineKeys.answerIntroduction[1]]: 'accept',
};

type AnyMutation = Mutation<any, any, any, any>;

export function isAnswerMutation(m: AnyMutation): boolean {
  const key = m.options.mutationKey;
  return key?.[0] === 'offline' && String(key[1]) in KIND_OF_KEY;
}

type AnswerVariables = { request_id?: string; accept?: boolean; people?: PersonVM[] };

function pendingOf(m: AnyMutation): { id: string } & PendingAnswer {
  const v = (m.state.variables ?? {}) as AnswerVariables;
  const kind = KIND_OF_KEY[String(m.options.mutationKey?.[1])];
  return {
    id: v.request_id ?? '',
    kind: kind === 'accept' && !v.accept ? 'ignore' : kind,
    people: Array.isArray(v.people) ? v.people : [],
  };
}

/** Answers queued or in flight, by request id. Survives a restart (the queue is persisted). */
export function usePendingAnswers(): PendingAnswers {
  const list = useMutationState({
    filters: { predicate: (m) => isAnswerMutation(m) && m.state.status === 'pending' },
    select: pendingOf,
  });
  const key = JSON.stringify(list);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Map(list.map(({ id, kind, people }) => [id, { kind, people }])), [key]);
}

/** The errors of answers that failed after they were sent (oldest first). */
export function useFailedAnswers(): unknown[] {
  return useMutationState({
    filters: { predicate: (m) => isAnswerMutation(m) && m.state.status === 'error' },
    select: (m) => m.state.error,
  });
}
