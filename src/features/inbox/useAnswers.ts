// The three small answers: I can help, Pass, and "Not now" to an introduction. Each waits for the
// network on the phone when there is none.
import { onlineManager, useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useToast } from '@/components';
import type { HelpAnswer } from '@/lib/api.types';
import { tidy } from '@/lib/format';
import { hapticOutcome } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { offlineKeys } from '@/lib/offlineQueue';

import { helpCopy, MAX_LINE, notNowConfirmCopy, passConfirmCopy } from './model';
import { markMomentSeen } from './moment/store';
import type { HelpVariables, PassVariables, RespondVariables } from './offline';
import { useOpenRequest } from './useOpenRequest';

type AnswerArgs = { requestId: string; onClose: () => void };

export type ConfirmModel = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  confirm: () => void;
};

/** Pass: nobody is told, so it is said once and quietly. */
export function usePassConfirm(args: AnswerArgs): ConfirmModel {
  const { request, answered } = useOpenRequest(args.requestId, args.onClose);
  const [now] = useState(() => new Date());
  const pass = useMutation<void, unknown, PassVariables>({ mutationKey: offlineKeys.passOnRequest });
  const { confirm, cancel, ...words } = passConfirmCopy(request?.requester.first_name ?? '', request?.closes_at ?? now.toISOString(), now);
  return {
    ...words,
    confirmLabel: confirm,
    cancelLabel: cancel,
    confirm: () => {
      if (!answered()) return;
      pass.mutate({ request_id: args.requestId });
      args.onClose();
    },
  };
}

/** "Not now" to an introduction. */
export function useNotNowConfirm(args: AnswerArgs): ConfirmModel {
  const { request, answered } = useOpenRequest(args.requestId, args.onClose);
  const [now] = useState(() => new Date());
  const respond = useMutation<{ conversation_id: string | null }, unknown, RespondVariables>({
    mutationKey: offlineKeys.respondToIntro,
  });
  const { confirm, cancel, ...words } = notNowConfirmCopy(
    request?.requester.first_name ?? '',
    request?.mutual.first_name ?? '',
    request?.closes_at ?? now.toISOString(),
    now,
  );
  return {
    ...words,
    confirmLabel: confirm,
    cancelLabel: cancel,
    confirm: () => {
      if (!answered()) return;
      respond.mutate({ request_id: args.requestId, accept: false });
      args.onClose();
    },
  };
}

export type HelpModel = ConfirmModel & {
  line: string;
  setLine: (value: string) => void;
  fieldLabel: string;
  maxLength: number;
};

/** "I can help": my chat with the asker opens, with their words at the top, then my first line if I wrote one. */
export function useHelp(args: AnswerArgs): HelpModel {
  const { request, answered } = useOpenRequest(args.requestId, args.onClose);
  const toast = useToast();
  const [line, setLine] = useState('');
  const help = useMutation<HelpAnswer, unknown, HelpVariables>({ mutationKey: offlineKeys.helpDirectly });
  const copy = helpCopy(request?.requester.first_name ?? '');
  return {
    title: copy.title,
    body: copy.body,
    fieldLabel: copy.fieldLabel,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    maxLength: MAX_LINE,
    line,
    setLine: (value) => setLine(value.slice(0, MAX_LINE)),
    confirm: () => {
      if (!answered()) return;
      const wasOnline = onlineManager.isOnline();
      const done = hapticOutcome('success');
      const note = tidy(line);
      void help
        .mutateAsync(note ? { request_id: args.requestId, note } : { request_id: args.requestId })
        .then(({ conversation_id }) => {
          done();
          // Sent later from the queue it does not take me away from what I am doing.
          if (!wasOnline) return;
          markMomentSeen(conversation_id);
          nav.push(routes.chat(conversation_id));
        })
        // The Inbox notice says why (useFailedAnswers).
        .catch(() => undefined);
      args.onClose();
      if (!wasOnline) toast.show(copy.saved);
    },
  };
}
