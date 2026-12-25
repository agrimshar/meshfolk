import { useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { connectUrl } from '@/lib/links';
import { queryKeys } from '@/lib/queryKeys';

import {
  CODE_LIFETIME_S,
  codeAnnouncement,
  countdownText,
  localExpiry,
  meetCopy,
  secondsLeft as secondsLeftAt,
  shouldFetchCode,
  visibleCode,
  type MyCode,
} from './model';

export type MyCodeModel = {
  link: string | null;
  secondsLeft: number;
  fraction: number;
  countdownText: string;
  announcement: string;
  /** Why there is no code. */
  error: string | null;
  offline: boolean;
};

async function fetchMyCode(): Promise<MyCode> {
  const t = await api.createQrToken();
  return { token: t.token, expiresAt: localExpiry(t.expires_at, Date.now()) };
}

/** The one query for my live code. Fetched only by hand (useMyCode), so nothing else ever makes a code. */
const myCodeQuery = queryOptions({
  queryKey: queryKeys.qrToken,
  queryFn: fetchMyCode,
  gcTime: CODE_LIFETIME_S * 1000,
  retry: false,
  // Offline, fail at once and show the offline line (as before), instead of a paused fetch.
  networkMode: 'always',
});

/**
 * My live code (F21). One in-memory TanStack query, ['qr-token'], never persisted.
 * - Fetches only through shouldFetchCode (model.ts): Meet active and (no code, or 3 s or less
 *   left, or my code was used), never while a fetch runs, 5 s after a failure, 60 s after
 *   rate_limited. client.fetchQuery shares a fetch already running, so two screens (Meet and the
 *   harness) never make two codes.
 * - Leaving Meet keeps the code. Coming back shows it with its true time left; a code that
 *   expired meanwhile is replaced by exactly one new one.
 * - The countdown ticks only while active; `since` (useActiveFocus) makes the first frame after
 *   a return read the clock of that moment.
 * - Returns no link while inactive, so a code from before never shows for a frame.
 */
export function useMyCode(active: boolean, since: number): MyCodeModel {
  const client = useQueryClient();
  const query = useQuery({
    ...myCodeQuery,
    enabled: false,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);

  const now = Math.max(tick, since);
  const code = query.data ?? null;
  // The query forgets its failure when the next try starts, and that try may hang for 20 seconds.
  // Why there is no code stays on screen until there is one.
  const [lastError, setLastError] = useState<unknown>(null);
  const error = query.error ?? (code ? null : lastError);
  if (error !== lastError) setLastError(error);
  const failure = error ? errorCode(error) : null;
  const due = shouldFetchCode({
    active,
    code,
    fetching: query.isFetching,
    failedAt: query.error ? query.errorUpdatedAt : null,
    rateLimited: failure === 'rate_limited',
    now,
  });

  useEffect(() => {
    if (due) void client.fetchQuery({ ...myCodeQuery, staleTime: 0 }).catch(() => undefined);
  }, [due, client]);

  const offline = failure === 'network';
  const why = offline ? meetCopy.noCode.offline : failure === 'unknown' || failure === 'not_allowed' ? meetCopy.noCode.failed : errorText(error, 'code');

  const shown = active ? visibleCode(code, now) : null;
  const left = shown ? secondsLeftAt(shown.expiresAt, now) : 0;
  return {
    link: shown ? connectUrl(shown.token) : null,
    secondsLeft: left,
    fraction: left / CODE_LIFETIME_S,
    countdownText: countdownText(left),
    announcement: codeAnnouncement,
    error: active && !shown && failure ? why : null,
    offline,
  };
}
