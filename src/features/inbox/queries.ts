// Inbox server data and the answers waiting in the offline queue.
import { useMutationState, useQuery, type Mutation } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { offlineKeys } from '@/lib/offlineQueue';
import { queryKeys } from '@/lib/queryKeys';
import { createStore } from '@/lib/store';

import type { PendingAnswer } from './model';

/**
 * "This request has closed." after an answer popup closed itself because its request went
 * away (answered on another device, passed, ignored, blocked, expired). Shown as the Inbox
 * notice until dismissed.
 */
export const closedNoticeStore = createStore<string | null>(null);

/**
 * True while Inbox is focused on Requests with a card that needs my answer on screen. Set by
 * useInbox(); the Inbox tip ("Answer on the card") shows only then (src/features/tips).
 */
export const inboxCardOnScreenStore = createStore<boolean>(false);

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

const ANSWER_KEYS = [offlineKeys.submitVouch[1], offlineKeys.passOnRequest[1], offlineKeys.respondToIntro[1]] as string[];

type AnyMutation = Mutation<any, any, any, any>;

export function isAnswerMutation(m: AnyMutation): boolean {
  const key = m.options.mutationKey;
  return key?.[0] === 'offline' && ANSWER_KEYS.includes(String(key[1]));
}

function answerKind(m: AnyMutation): PendingAnswer {
  const kind = m.options.mutationKey?.[1];
  if (kind === offlineKeys.submitVouch[1]) return 'vouch';
  if (kind === offlineKeys.passOnRequest[1]) return 'pass';
  return (m.state.variables as { accept?: boolean } | undefined)?.accept ? 'accept' : 'ignore';
}

/** Answers queued or in flight, by request id. Survives a restart (the queue is persisted). */
export function usePendingAnswers(): ReadonlyMap<string, PendingAnswer> {
  const list = useMutationState({
    filters: { predicate: (m) => isAnswerMutation(m) && m.state.status === 'pending' },
    select: (m) => ({ id: (m.state.variables as { request_id?: string } | undefined)?.request_id ?? '', kind: answerKind(m) }),
  });
  const key = list.map((p) => `${p.id}:${p.kind}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Map(list.map((p) => [p.id, p.kind])), [key]);
}

/** The errors of answers that failed after they were sent (oldest first). */
export function useFailedAnswers(): unknown[] {
  return useMutationState({
    filters: { predicate: (m) => isAnswerMutation(m) && m.state.status === 'error' },
    select: (m) => m.state.error,
  });
}
