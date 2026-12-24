// Asking someone I met: my limits, the Ask button and the Ask popup.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useSession } from '@/features/auth/session';
import { aiStaleTime, aiText, withAiCap } from '@/lib/ai';
import type { AskStatus } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { HOUR, tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { cutAtWord, useSpeechInput, type SpeechInput } from '@/lib/speech';

import {
  askButtonVM,
  askCopy,
  askLimitLine,
  askPopupCopy,
  askState,
  fallbackIntroDraft,
  MAX_ASK,
  nextAskChange,
  type AskButtonVM,
  type AskState,
  type AskTarget,
} from './askModel';

/** My ask status is fetched again when older than this, when an Ask button or the Ask popup mounts. */
const ASK_STATUS_STALE_MS = 15 * 1000;

/**
 * My limits on asking, with the time they are read against. When a cooldown or the daily limit
 * ends, `now` moves on and the status is fetched again, so "Ask again at 9:40" turns back into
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

export type AskPopupModel = {
  /** "Ask Sam, or someone Sam knows". */
  title: string;
  chain: { myFace: number; mutualFace: number; mutualName: string };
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
  sendLabel: string;
  canSend: boolean;
  sending: boolean;
  /** Why it did not go. */
  error: string | null;
  /** A limit of mine is reached: this line holds Send. */
  limitLine: string | null;
  send: () => void;
};

const NO_EXAMPLES: readonly string[] = [];

/**
 * The Ask popup. One field, and what it holds is what is sent.
 * - From a person's page it starts empty, with a mic and two examples.
 * - From a search it starts with a draft: a plain one at once, the AI's if it comes within 4 s and
 *   nothing was typed.
 * - From "Ask someone else" it holds the words of the earlier ask.
 * Nothing is sent without "Send to Sam". Sending closes the popup and opens Inbox on Requests.
 */
export function useAskPopup(target: AskTarget | null, options: { onClose: () => void }): AskPopupModel {
  const { profile, status: session } = useSession();
  const client = useQueryClient();
  const name = target?.mutual.firstName ?? '';
  const mutualId = target?.mutual.id ?? '';
  const searched = Boolean(target && target.count !== null && target.message === undefined);
  const targetKey = target ? `${target.mutual.id}|${target.ask}|${target.tags.join(',')}|${target.message ?? ''}` : '';
  // What the person typed, and the last error, belong to one target: a new target starts clean.
  const [typed, setTyped] = useState<{ key: string; text: string } | null>(null);
  const [failure, setFailure] = useState<{ key: string; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const { status: askStatus, now } = useAskStatus();
  const copy = askPopupCopy(name);

  const write = (text: string) => {
    setFailure(null);
    setTyped({ key: targetKey, text: text.slice(0, MAX_ASK) });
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

  const mine = typed && typed.key === targetKey ? typed.text : null;
  const start = !target ? '' : searched ? (aiText(draft.data) ?? fallbackIntroDraft(target.ask, name, target.tags)) : (target.message ?? '');
  const message = mine ?? start;
  const body = tidy(message);
  const drafted = searched && mine === null && body.length > 0;
  const limitLine = askLimitLine(askStatus, now);
  const canSend = Boolean(target) && body.length > 0 && body.length <= MAX_ASK && !sending && !speech.busy && !limitLine;

  return {
    title: copy.title,
    chain: { myFace: profile?.avatar ?? 0, mutualFace: target?.mutual.face ?? 0, mutualName: name },
    whoSees: copy.whoSees,
    message,
    setMessage: write,
    drafted,
    fieldLabel: drafted ? copy.drafted : searched ? copy.message : askCopy.field,
    placeholder: askCopy.field,
    speech: drafted ? null : speech,
    examples: !searched && body.length === 0 && !speech.busy ? askCopy.examples : NO_EXAMPLES,
    pickExample: write,
    sendLabel: copy.send,
    canSend,
    sending,
    error: failure && failure.key === targetKey ? failure.text : null,
    limitLine,
    send: () => {
      if (!target || !canSend) return;
      setSending(true);
      setFailure(null);
      api
        .createIntroRequest({ mutual_id: target.mutual.id, message: body, tags: target.tags })
        .then(() => {
          // The next ask to this person starts from a fresh draft, not this edit. No optimistic
          // row: Inbox refetches, so an ask the server already had (it returns the open request's
          // id for an identical ask) shows once. This person's button now reads "Asked".
          setTyped(null);
          void client.invalidateQueries({ queryKey: queryKeys.inbox });
          void client.invalidateQueries({ queryKey: queryKeys.askStatus });
          options.onClose();
          nav.push(`${routes.inboxRequests}&at=${Date.now()}`);
          appEvents.asked.emit();
        })
        .catch((e: unknown) => {
          setFailure({ key: targetKey, text: errorText(e, 'ask') });
          // A limit the status did not show yet: fetch it, so the button and the line catch up.
          if (errorCode(e).startsWith('ask_')) void client.invalidateQueries({ queryKey: queryKeys.askStatus });
        })
        .finally(() => setSending(false));
    },
  };
}
