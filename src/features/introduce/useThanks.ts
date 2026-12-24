// "Thank Sam": an ordinary message that I can edit, into our own chat. It needs a network: the words
// stay in the field when it fails. "Not now" ends the asking for good and tells nobody.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useToast } from '@/components';
import { useSession } from '@/features/auth/session';
import type { NextStep } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { queryKeys } from '@/lib/queryKeys';

import { canSendThanks, MAX_THANKS, thankCopy, type Thankable } from './madeModel';
import { useOpenThanksQuery } from './queries';
import { useResetWhenBack } from './useResetWhenBack';

/** `leaves`: the popup lets the words go, and calls back when they are with Sam. It closes then. */
export function useThank(thanks: Thankable, onClose: () => void, leaves: (arrived: () => void) => void) {
  const client = useQueryClient();
  const toast = useToast();
  const { profile } = useSession();
  const copy = thankCopy(thanks);
  const [text, setText] = useState(copy.draft);
  const busy = useRef(false);
  const settled = () => {
    // The step that asked is done: it does not come back for the time a fresh one takes.
    client.setQueryData<NextStep | null>(queryKeys.nextStep, (step) =>
      step?.kind === 'thanks' && step.conversation_id === thanks.conversation_id ? null : step,
    );
    void client.invalidateQueries({ queryKey: queryKeys.nextStep });
    void client.invalidateQueries({ queryKey: queryKeys.openThanks });
  };
  const send = useMutation({
    mutationFn: () => api.thankIntroducer(thanks.conversation_id, tidy(text)),
    onSuccess: ({ conversation_id }) => {
      haptics.light();
      void client.invalidateQueries({ queryKey: queryKeys.chats });
      void client.invalidateQueries({ queryKey: queryKeys.messages(conversation_id) });
      toast.say(copy.sent);
      leaves(() => {
        settled();
        onClose();
      });
    },
    onSettled: () => (busy.current = false),
  });
  useResetWhenBack(send);
  return {
    copy,
    myFace: profile?.avatar ?? 0,
    text,
    setText: (next: string) => {
      setText(next);
      // Why it did not go is over with the next word.
      if (send.isError) send.reset();
    },
    maxLength: MAX_THANKS,
    canSend: canSendThanks(text),
    sending: send.isPending,
    sent: send.isSuccess,
    error: send.isError ? errorText(send.error, 'thank') : null,
    send: () => {
      if (busy.current || send.isSuccess || !canSendThanks(text)) return;
      busy.current = true;
      send.mutate();
    },
    notNow: () => {
      onClose();
      // The step on Network comes back when this failed: it may ask once more.
      if (thanks.ask_now) void api.dismissThanks(thanks.conversation_id).then(settled, () => undefined);
    },
  };
}

/** What I can still say thank you for in this group chat, for its menu; else null. */
export function useThanksHere(conversationId: string, isGroup: boolean): Thankable | null {
  return useOpenThanksQuery(isGroup).data?.find((t) => t.conversation_id === conversationId) ?? null;
}
