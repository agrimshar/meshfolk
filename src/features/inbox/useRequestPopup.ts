// One of my own asks, opened: wait, stop waiting, or go on.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useToast, type ButtonVariant } from '@/components';
import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';

import { requestPopupCopy, requestPopupVM, type RequestPopupVM } from './model';
import { useInboxQuery, usePastQuery } from './queries';
import { useClock } from './useClock';
import { useKeepLooking } from './useKeepLooking';

export type RequestPopupModel = {
  /** Null while it loads. */
  request: RequestPopupVM | null;
  title: string;
  myFace: number;
  copy: ReturnType<typeof requestPopupCopy>;
  /** The next steps, the first one filled unless it says otherwise. */
  actions: { label: string; onPress: () => void; variant?: ButtonVariant }[];
  step: 'view' | 'confirm';
  keep: () => void;
  confirmCancel: () => void;
  cancelling: boolean;
  error: string | null;
};

export function useRequestPopup(args: { requestId: string; onClose: () => void }): RequestPopupModel {
  const { profile } = useSession();
  const client = useQueryClient();
  const inbox = useInboxQuery();
  const past = usePastQuery();
  const now = useClock();
  const keepLooking = useKeepLooking();
  const { say } = useToast();
  const found = inbox.data?.find((r) => r.id === args.requestId) ?? past.data?.find((r) => r.id === args.requestId);
  // The last known request keeps the words whole while the popup closes.
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);
  const request = found ?? last;
  const [step, setStep] = useState<'view' | 'confirm'>('view');
  const [error, setError] = useState<string | null>(null);
  const close = useRef(args.onClose);
  useEffect(() => {
    close.current = args.onClose;
  });

  useEffect(() => {
    void inbox.refetch({ cancelRefetch: false });
    void client.invalidateQueries({ queryKey: queryKeys.askStatus });
    // Once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [args.requestId]);

  const gone = inbox.isFetched && past.isFetched && !inbox.isFetching && !found;
  useEffect(() => {
    if (gone) close.current();
  }, [gone]);

  const vm = request ? requestPopupVM(request, now) : null;
  const copy = requestPopupCopy(vm?.mutual.firstName ?? '');

  // Never queued: a stop that is sent hours later could end an ask that was answered meanwhile.
  const cancel = useMutation({
    mutationFn: (id: string) => api.cancelIntroRequest(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.inbox });
      void client.invalidateQueries({ queryKey: queryKeys.pastRequests });
      void client.invalidateQueries({ queryKey: queryKeys.askStatus });
      close.current();
      say(copy.said);
    },
    onError: (e: unknown) => {
      setError(errorText(e, 'answer'));
      // It may have been answered or closed meanwhile: the popup then shows that instead.
      void client.invalidateQueries({ queryKey: queryKeys.inbox });
      void client.invalidateQueries({ queryKey: queryKeys.askStatus });
    },
  });

  const waiting = vm?.status === 'waiting';
  // Close first: a popup never sits over the screen it opened.
  const go = (then: () => void) => () => {
    args.onClose();
    then();
  };

  const actions: RequestPopupModel['actions'] = [];
  if (vm?.status === 'waiting') {
    actions.push({
      label: copy.stop,
      variant: 'tonal',
      onPress: () => {
        setError(null);
        setStep('confirm');
      },
    });
  } else if (vm?.status === 'accepted' && vm.href) {
    const { href } = vm;
    actions.push({ label: copy.openChat, onPress: go(() => nav.push(href)) });
  } else if (vm?.status === 'closed') {
    actions.push({ label: copy.askElse, onPress: go(() => nav.push(routes.askSomeoneElse(args.requestId))) });
    if (keepLooking) actions.push({ label: copy.keepLooking, onPress: go(() => keepLooking(args.requestId)) });
  }

  return {
    request: vm,
    title: vm?.title ?? '',
    myFace: profile?.avatar ?? 0,
    copy,
    actions,
    // The confirm lasts only while there is something to stop.
    step: step === 'confirm' && waiting ? 'confirm' : 'view',
    keep: () => {
      setError(null);
      setStep('view');
    },
    confirmCancel: () => {
      if (!request || !waiting || cancel.isPending) return;
      setError(null);
      cancel.mutate(request.id);
    },
    cancelling: cancel.isPending,
    error,
  };
}
