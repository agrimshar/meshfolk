// "Keep looking" on an ask of mine that closed (docs/product.md, "An ask never hits a wall"): its
// words are kept for 60 days, and I hear when somebody I know may be able to help.
import { useQueryClient } from '@tanstack/react-query';

import { useToast } from '@/components';
import { useKeep, useKeptToast } from '@/features/network/useKeep';
import type { InboxRequest } from '@/lib/api.types';
import { errorText } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';

import { askPreview } from './model';

/** Keeps that ask's words, without the greeting, then says so in a toast with the way to them. */
export function useKeepLooking(): ((requestId: string) => void) | null {
  const client = useQueryClient();
  const toast = useToast();
  const { keep } = useKeep();
  const kept = useKeptToast();
  return (requestId) => {
    const lists = [queryKeys.inbox, queryKeys.pastRequests].flatMap((key) => client.getQueryData<InboxRequest[]>(key) ?? []);
    const ask = lists.find((r) => r.id === requestId);
    if (!ask) {
      toast.show(errorText({ code: 'not_allowed' }, 'keep'), { problem: true });
      return;
    }
    keep(
      { message: askPreview(ask.message, ask.mutual.first_name), tags: ask.tags },
      { onKept: kept, onError: (line) => toast.show(line, { problem: true }) },
    );
  };
}
