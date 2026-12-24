// The screen of the asks I keep.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useToast } from '@/components';
import { api } from '@/lib/backend';
import type { KeptAsk } from '@/lib/api.types';
import { KEPT_ASKS_LIMIT } from '@/lib/contract/nextStep';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';

import { keptAskVM, keptCopy, type KeptAskVM } from './keptModel';
import { useKeptAsksQuery } from './queries';

export type KeptAsksModel = {
  status: 'loading' | 'error' | 'empty' | 'ready';
  copy: typeof keptCopy;
  rows: KeptAskVM[];
  /** No room for another. */
  full: boolean;
  error: string | null;
  retry: () => void;
  back: () => void;
  /** "Stop looking", with a question first. */
  stop: { visible: boolean; ask: (id: string) => void; confirm: () => void; close: () => void; pending: boolean; error: string | null };
};

export function useKeptAsks(): KeptAsksModel {
  const client = useQueryClient();
  const query = useKeptAsksQuery();
  const [now] = useState(() => new Date());
  const { say } = useToast();
  const [stopping, setStopping] = useState<string | null>(null);
  const drop = useMutation({
    mutationFn: (id: string) => api.dropAsk(id),
    onSuccess: (_, id) => {
      setStopping(null);
      say(keptCopy.stopped);
      client.setQueryData<KeptAsk[]>(queryKeys.keptAsks, (list) => list?.filter((ask) => ask.id !== id));
      void client.invalidateQueries({ queryKey: queryKeys.nextStep });
    },
  });
  const rows = (query.data ?? []).map((ask) => keptAskVM(ask, now));
  let status: KeptAsksModel['status'] = 'loading';
  if (query.data) status = rows.length === 0 ? 'empty' : 'ready';
  else if (query.isError) status = 'error';

  return {
    status,
    copy: keptCopy,
    rows,
    full: rows.length >= KEPT_ASKS_LIMIT,
    error: status === 'error' ? errorText(query.error, 'load') : null,
    retry: () => void query.refetch(),
    back: () => nav.back(routes.network),
    stop: {
      visible: stopping !== null,
      ask: (id) => {
        drop.reset();
        setStopping(id);
      },
      confirm: () => {
        if (stopping && !drop.isPending) drop.mutate(stopping);
      },
      close: () => setStopping(null),
      pending: drop.isPending,
      error: drop.isError ? errorText(drop.error, 'keep') : null,
    },
  };
}
