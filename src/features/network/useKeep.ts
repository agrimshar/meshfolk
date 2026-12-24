// "Keep looking": the words are kept for 60 days, and I hear when somebody I know may be able to help.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useToast } from '@/components';
import type { KeepAskInput } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';

import { keptCopy } from './keptModel';

export type KeepModel = {
  keep: (words: KeepAskInput, then?: { onKept?: () => void; onError?: (line: string) => void }) => void;
  pending: boolean;
  error: string | null;
  clearError: () => void;
};

export function useKeep(): KeepModel {
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: ({ message, tags }: KeepAskInput) => api.keepAsk({ message: message.trim(), tags }),
    onSuccess: async () => {
      haptics.success();
      void client.invalidateQueries({ queryKey: queryKeys.nextStep });
      // Whoever shows that it is kept reads the list: wait for it, so nothing blinks between.
      await client.invalidateQueries({ queryKey: queryKeys.keptAsks });
    },
  });
  return {
    keep: (words, { onKept, onError } = {}) => {
      if (send.isPending) return;
      send.mutate(words, { onSuccess: onKept, onError: (e) => onError?.(errorText(e, 'keep')) });
    },
    pending: send.isPending,
    error: send.isError ? errorText(send.error, 'keep') : null,
    clearError: () => {
      if (send.isError) send.reset();
    },
  };
}

/** Says that it is kept, with the way there, where the screen does not show it by itself. */
export function useKeptToast(): () => void {
  const toast = useToast();
  return () => toast.show(keptCopy.kept, { action: { label: keptCopy.see, onPress: () => nav.push(routes.asks) } });
}
