import { useEffect, useRef, useState } from 'react';

import { REQUEST_CLOSED_LINE } from '@/lib/errors';

import { answerPopupStep, type Req } from './model';
import { closedNoticeStore, useInboxQuery } from './queries';

/**
 * The request an open answer is about. If it goes away meanwhile, the answer closes itself, and
 * the Inbox says "This request has closed." unless I answered it here (answerPopupStep in
 * model.ts). Call `answered()` before sending, and send only when it says true: a second press on the
 * same button, before the popup is gone, is not a second answer. The last known request keeps the words whole until
 * the popup is gone. `open`: it can still be answered; the default is that it waits for me.
 *
 * The list saved on the phone may be older than the ask (opened from a notification): only a list
 * read since says that it is over. `sure` is true from then on.
 */
export function useOpenRequest(requestId: string, onClose: () => void, open: (r: Req) => boolean = waitsForMe) {
  const inbox = useInboxQuery();
  const current = inbox.data?.find((r) => r.id === requestId);
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const [answeredHere, setAnsweredHere] = useState(false);
  const given = useRef(false);
  const answered = (): boolean => {
    if (given.current) return false;
    given.current = true;
    setAnsweredHere(true);
    return true;
  };
  const isOpen = Boolean(current && open(current));
  const sure = inbox.isFetchedAfterMount && inbox.isSuccess;
  const { refetch } = inbox;
  useEffect(() => {
    if (!isOpen && !sure) void refetch({ cancelRefetch: false });
  }, [isOpen, sure, refetch]);
  const step = answerPopupStep({ loaded: sure, open: isOpen, answeredHere });
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (step === 'stay') return;
    if (step === 'closeAndTell') closedNoticeStore.set(REQUEST_CLOSED_LINE);
    close.current();
  }, [step]);
  return { inbox, sure, request: current ?? last, answered, answeredHere };
}

const waitsForMe = (r: Req) => r.status === 'needs_answer';
