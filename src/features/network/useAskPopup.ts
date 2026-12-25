// The Ask popup: the words, the draft, and what sending does.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useToast } from '@/components';
import { useSession } from '@/features/auth/session';
import { sectionRequests } from '@/features/inbox/model';
import { aiStaleTime, aiText, withAiCap } from '@/lib/ai';
import type { InboxRequest } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { cutAtWord, useSpeechInput, type SpeechInput } from '@/lib/speech';
import { useTheme } from '@/theme';

import { askCopy, askLimitLine, askPopupCopy, fallbackIntroDraft, MAX_ASK, type AskTarget } from './askModel';
import { dropUnsent, keepUnsent, useUnsent } from './unsent';
import { useAskStatus } from './useAsk';

/** The popup waits this long, at most, for Inbox to have the ask that was just sent. */
const INBOX_WAIT_MS = 1200;

export type AskPopupModel = {
  /** "Ask Sam, or someone Sam knows". */
  title: string;
  /** `asked` once it is sent: the thread to them draws itself. */
  chain: { myFace: number; mutualFace: number; mutualName: string; asked: boolean };
  /** Who will read it. */
  whoSees: string;
  message: string;
  setMessage: (value: string) => void;
  /** The text is still the draft written for me: the field shows its pencil. */
  drafted: boolean;
  fieldLabel: string;
  placeholder: string;
  /** The mic in the field; null while the field holds a draft. */
  speech: SpeechInput | null;
  /** Two real asks, while the field is empty; a tap puts one in. */
  examples: readonly string[];
  pickExample: (text: string) => void;
  /** "Send to Sam", then "Sent to Sam" for the moment before the popup closes. */
  sendLabel: string;
  canSend: boolean;
  /** On its way, or there and about to close: nothing can be pressed or closed. */
  phase: 'writing' | 'sending' | 'sent';
  /** Why it did not go. */
  error: string | null;
  /** A limit of mine is reached: this line holds Send. */
  limitLine: string | null;
  send: () => void;
  close: () => void;
};

const NO_EXAMPLES: readonly string[] = [];
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * One field, and what it holds is what is sent.
 * - From a person's page it starts empty, with a mic and two examples.
 * - From a search it starts with a draft: a plain one at once, the AI's if it comes within 4 s and
 *   nothing was typed.
 * - From "Ask someone else" it holds the words of the earlier ask.
 * What I typed and did not send is there again the next time (unsent.ts). Nothing is sent without
 * "Send to Sam". Sent, the thread to Sam draws itself while Inbox fetches the ask; then the popup
 * closes and Inbox opens on Requests. The words stay in the field until it is gone.
 */
export function useAskPopup(target: AskTarget | null, { visible, onClose }: { visible: boolean; onClose: () => void }): AskPopupModel {
  const { profile, status: session } = useSession();
  const { motion } = useTheme();
  const { say } = useToast();
  const client = useQueryClient();
  const name = target?.mutual.firstName ?? '';
  const mutualId = target?.mutual.id ?? '';
  const searched = Boolean(target && target.count !== null && target.message === undefined);
  const typed = useUnsent(target);
  const [failure, setFailure] = useState<string | null>(null);
  /** What went, from the press on. */
  const [out, setOut] = useState<{ text: string; phase: 'sending' | 'sent' } | null>(null);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    // Opened: starts clean. While it closes, everything stays as it was.
    if (visible) {
      setOut(null);
      setFailure(null);
    }
  }
  const { status: askStatus, now } = useAskStatus();
  const copy = askPopupCopy(name);

  const write = (text: string) => {
    if (!target || out) return;
    setFailure(null);
    keepUnsent(target, text.slice(0, MAX_ASK));
  };
  const speech = useSpeechInput({ onResult: (text) => write(cutAtWord(text, MAX_ASK)) });

  const draftAsk = searched ? (target?.ask ?? '') : '';
  const draft = useQuery({
    queryKey: queryKeys.introDraft(mutualId, draftAsk),
    queryFn: () => withAiCap(() => api.ai.draftIntro({ ask: draftAsk, mutual_first_name: name })),
    enabled: session === 'ready' && draftAsk.length > 0,
    staleTime: aiStaleTime,
    retry: false,
  });

  const start = !target ? '' : searched ? (aiText(draft.data) ?? fallbackIntroDraft(target.ask, name, target.tags)) : (target.message ?? '');
  const message = out?.text ?? typed ?? start;
  const body = tidy(message);
  const phase = out?.phase ?? 'writing';
  const drafted = searched && !out && typed === null && body.length > 0;
  const limitLine = out ? null : askLimitLine(askStatus, now);
  const canSend = Boolean(target) && body.length > 0 && body.length <= MAX_ASK && !out && !speech.busy && !limitLine;

  const sent = async () => {
    setOut({ text: message, phase: 'sent' });
    dropUnsent(mutualId);
    haptics.light();
    say(`${copy.sent}.`);
    void client.invalidateQueries({ queryKey: queryKeys.askStatus });
    // No optimistic row: Inbox fetches it, so an ask the server already had (an identical one
    // returns the open request's id) shows once. It has it before it is on screen.
    const fetched = client.refetchQueries({ queryKey: queryKeys.inbox, exact: true });
    await Promise.all([wait(motion.durations.progress), Promise.race([fetched, wait(INBOX_WAIT_MS)])]);
    // Too slow: Inbox then opens as loading, never as "Nothing here yet".
    // (The list may hold what is over: Requests shows none of that.)
    const inbox = client.getQueryCache().find<InboxRequest[]>({ queryKey: queryKeys.inbox, exact: true });
    if (inbox?.state.data && sectionRequests(inbox.state.data, { now: new Date() }).empty) inbox.setState({ data: undefined, status: 'pending', dataUpdatedAt: 0 });
    onClose();
    nav.push(`${routes.inboxRequests}&at=${Date.now()}`);
    appEvents.asked.emit();
  };

  return {
    title: copy.title,
    chain: { myFace: profile?.avatar ?? 0, mutualFace: target?.mutual.face ?? 0, mutualName: name, asked: phase === 'sent' },
    whoSees: copy.whoSees,
    message,
    setMessage: write,
    drafted,
    fieldLabel: drafted ? copy.drafted : searched ? copy.message : askCopy.field,
    placeholder: askCopy.field,
    speech: drafted ? null : speech,
    examples: !searched && body.length === 0 && !speech.busy ? askCopy.examples : NO_EXAMPLES,
    pickExample: write,
    sendLabel: phase === 'sent' ? copy.sent : copy.send,
    canSend,
    phase,
    error: failure,
    limitLine,
    send: () => {
      if (!target || !canSend) return;
      setOut({ text: message, phase: 'sending' });
      setFailure(null);
      api
        .createIntroRequest({ mutual_id: target.mutual.id, message: body, tags: target.tags })
        .then(sent)
        .catch((e: unknown) => {
          setOut(null);
          setFailure(errorText(e, 'ask'));
          // A limit the status did not show yet: fetch it, so the button and the line catch up.
          if (errorCode(e).startsWith('ask_')) void client.invalidateQueries({ queryKey: queryKeys.askStatus });
        });
    },
    close: () => {
      dropUnsent(mutualId, { blank: true });
      onClose();
    },
  };
}
