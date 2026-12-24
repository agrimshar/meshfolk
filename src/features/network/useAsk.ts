// Asking someone I met: my limits and the Ask button. The Ask popup: useAskPopup.ts.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useSession } from '@/features/auth/session';
import type { AskStatus } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { HOUR } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';

import { askButtonVM, askState, nextAskChange, type AskButtonVM, type AskState } from './askModel';

/** My ask status is fetched again when older than this, when an Ask button or the Ask popup mounts. */
const ASK_STATUS_STALE_MS = 15 * 1000;

/**
 * My limits on asking, with the time they are read against. When a cooldown or the daily limit
 * ends, `now` moves on and the status is fetched again, so "Ask again at 9:40 PM" turns back into
 * "Ask Sam" on time with nothing pressed. Fetched again also after a send, a limit error, a
 * cancel and an accept (intro_accepted, src/lib/realtime/).
 */
export function useAskStatus(): { status: AskStatus | undefined; now: Date } {
  const { status: session } = useSession();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.askStatus,
    queryFn: () => api.getAskStatus(),
    enabled: session === 'ready',
    staleTime: ASK_STATUS_STALE_MS,
  });
  const [now, setNow] = useState(() => new Date());
  const next = nextAskChange(query.data, now);
  useEffect(() => {
    if (next === null) return undefined;
    // A second late, so the server agrees; at most an hour at a time (a phone that slept).
    const wait = Math.min(Math.max(next - Date.now(), 0) + 1000, HOUR);
    const t = setTimeout(() => {
      setNow(new Date());
      void client.invalidateQueries({ queryKey: queryKeys.askStatus });
    }, wait);
    return () => clearTimeout(t);
  }, [next, client]);
  return { status: query.data, now };
}

export type AskButtonModel = AskButtonVM & { state: AskState };

/** The Ask pill (search) or "Ask Sam for help" (a person's page) for one person. */
export function useAskButton(mutual: { id: string; firstName: string }, where: 'search' | 'profile'): AskButtonModel {
  const { status, now } = useAskStatus();
  const state = askState(status, mutual.id, now);
  return { ...askButtonVM(state, mutual.firstName, where, now), state };
}
