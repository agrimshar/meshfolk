// "Thank Sam": an ordinary message that I can edit, into our own chat. It needs a network: the words
// stay in the field when it fails. "Not now" ends the asking for good and tells nobody.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useToast } from '@/components';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { queryKeys } from '@/lib/queryKeys';

import { canSendThanks, MAX_THANKS, thankCopy, type Thankable } from './madeModel';
import { useOpenThanksQuery } from './queries';
import { useResetWhenBack } from './useResetWhenBack';

export function useThank(thanks: Thankable, onClose: () => void) {
  const client = useQueryClient();
  const toast = useToast();
  const copy = thankCopy(thanks);
  const [text, setText] = useState(copy.draft);
  const busy = useRef(false);
  const settled = () => {
    void client.invalidateQueries({ queryKey: queryKeys.openThanks });
    void client.invalidateQueries({ queryKey: queryKeys.nextStep });
  };
  const send = useMutation({
    mutationFn: () => api.thankIntroducer(thanks.conversation_id, tidy(text)),
    onSuccess: ({ conversation_id }) => {
      haptics.success();
      settled();
      void client.invalidateQueries({ queryKey: queryKeys.chats });
      void client.invalidateQueries({ queryKey: queryKeys.messages(conversation_id) });
      toast.show(copy.sent);
      onClose();
    },
    onSettled: () => (busy.current = false),
  });
  useResetWhenBack(send);
  return {
    copy,
    text,
    setText: (next: string) => {
      setText(next);
      // Why it did not go is over with the next word.
      if (send.isError) send.reset();
    },
    maxLength: MAX_THANKS,
    canSend: canSendThanks(text),
    sending: send.isPending,
    error: send.isError ? errorText(send.error, 'thank') : null,
    send: () => {
      if (busy.current || !canSendThanks(text)) return;
      busy.current = true;
      send.mutate();
    },
    notNow: () => {
      onClose();
      // A failure only means that it may be asked once more.
      if (thanks.ask_now) void api.dismissThanks(thanks.conversation_id).then(settled, () => undefined);
    },
  };
}

/** What I can still say thank you for in this group chat, for its menu; else null. */
export function useThanksHere(conversationId: string, isGroup: boolean): Thankable | null {
  return useOpenThanksQuery(isGroup).data?.find((t) => t.conversation_id === conversationId) ?? null;
}
