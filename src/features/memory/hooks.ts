// My private line about someone, and the story the two of us share.
//
// useNote(contactId, saved)     { value (what I last wrote, also while it waits to be sent),
//                               save(text) (resolves once it is kept, on the phone or on the
//                               server; rejects only when it can never be), line (under it, while
//                               only the phone has it; else null) }: <InlineNote value onSave>.
// useMyLines(people)            The same people with the lines the server does not have yet.
// useStory(contactId, facts)    get_story, with `facts` to draw until it answers. Asks nothing while
//                               they are undefined (the person is not loaded, or not mine to see).
// useLastPlace()                Where I met somebody last, as I wrote it (this device only).
// useFirstNote(contactId, onDone)  Everything <FirstNote> shows.
import { useMutationState, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useSession } from '@/features/auth/session';
import { useNetworkQuery } from '@/features/network/queries';
import type { StoryFact, Uuid } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { NOTE_MAX } from '@/lib/contract/memory';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { offlineKeys } from '@/lib/offlineQueue';
import { queryKeys } from '@/lib/queryKeys';
import { createStore, useStore } from '@/lib/store';

import { firstNoteCopy, noteCopy, placeFor, placeIn, type LastPlace } from './model';
import type { SetNoteVariables } from './offline';

type QueuedNote = SetNoteVariables & { at: number; state: 'saving' | 'waiting' | 'failed'; error: unknown };

/** The lines the server does not have yet, the last one of each person. */
function useQueuedNotes(): Map<Uuid, QueuedNote> {
  const queued = useMutationState<QueuedNote | null>({
    filters: { mutationKey: offlineKeys.setNote },
    select: ({ state }) => {
      const v = state.variables as SetNoteVariables | undefined;
      if (!v || state.status === 'success') return null;
      const now = state.status === 'error' ? 'failed' : state.isPaused || state.failureCount > 0 ? 'waiting' : 'saving';
      return { contact_id: v.contact_id, body: v.body, at: state.submittedAt, state: now, error: state.error };
    },
  });
  return useMemo(() => {
    const last = new Map<Uuid, QueuedNote>();
    for (const note of queued) {
      if (note && note.at >= (last.get(note.contact_id)?.at ?? 0)) last.set(note.contact_id, note);
    }
    return last;
  }, [queued]);
}

/** Time for a usual answer. Nobody waits longer: the queue has had the words on the phone from the start. */
const SAVE_WAIT_MS = 800;

/** Send it, or keep it to send later. Resolves when either is sure, or after SAVE_WAIT_MS. */
function keepNote(client: QueryClient, variables: SetNoteVariables): Promise<void> {
  // What still waited is out of date now. One that is on its way goes first (the scope).
  const cache = client.getMutationCache();
  for (const m of cache.findAll({ mutationKey: offlineKeys.setNote })) {
    if ((m.state.variables as SetNoteVariables).contact_id === variables.contact_id && (m.state.isPaused || m.state.status === 'error')) {
      cache.remove(m);
    }
  }
  const mutation = cache.build<string | null, unknown, SetNoteVariables, unknown>(client, {
    mutationKey: offlineKeys.setNote,
    scope: { id: `note:${variables.contact_id}` },
  });
  return new Promise((resolve, reject) => {
    const done = () => {
      stop();
      clearTimeout(timer);
    };
    const kept = () => {
      done();
      resolve();
    };
    const stop = cache.subscribe(() => {
      const { status, isPaused, failureCount } = mutation.state;
      if (status === 'pending' && (isPaused || failureCount > 0)) kept();
    });
    const timer = setTimeout(kept, SAVE_WAIT_MS);
    mutation.execute(variables).then(kept, (error: unknown) => {
      done();
      reject(error);
    });
  });
}

export function useNote(contactId: Uuid, saved: string | null) {
  const client = useQueryClient();
  const queued = useQueuedNotes().get(contactId);
  const save = useCallback(
    (text: string) => keepNote(client, { contact_id: contactId, body: tidy(text) }),
    [client, contactId],
  );
  return {
    value: queued ? queued.body || null : saved,
    save,
    line: queued ? noteLine(queued) : null,
  };
}

function noteLine({ state, error }: QueuedNote): string | null {
  if (state === 'waiting') return noteCopy.waiting;
  return state === 'failed' ? errorText(error, 'person') : null;
}

/** People with my lines as I last wrote them, for a list or a search. */
export function useMyLines<T extends { id: Uuid; note: string | null }>(people: readonly T[]): readonly T[] {
  const queued = useQueuedNotes();
  return useMemo(() => {
    if (queued.size === 0) return people;
    return people.map((p) => {
      const mine = queued.get(p.id);
      return mine ? { ...p, note: mine.body || null } : p;
    });
  }, [people, queued]);
}

export function useStory(contactId: Uuid, until: StoryFact[] | undefined): StoryFact[] {
  const { status } = useSession();
  const { data } = useQuery({
    queryKey: queryKeys.story(contactId),
    queryFn: () => api.getStory(contactId),
    enabled: status === 'ready' && until !== undefined,
    placeholderData: until,
  });
  return data ?? until ?? [];
}

const lastPlace = createStore<LastPlace | null>(null, { persistKey: 'last-place' });

export function useLastPlace(): { last: LastPlace | null; remember: (place: LastPlace) => void } {
  return { last: useStore(lastPlace), remember: lastPlace.set };
}

export type FirstNoteModel = {
  /** 'hidden': I have written about them before, so there is nothing to ask. */
  state: 'hidden' | 'idle' | 'saving' | 'saved';
  /** The field is open. */
  open: boolean;
  start: () => void;
  text: string;
  setText: (text: string) => void;
  maxLength: number;
  canSave: boolean;
  save: () => void;
  /** Throws the words away and closes the field. Nothing else does. */
  cancel: () => void;
  /** Keep the place of the last person for this one too; null when there is none to offer. */
  samePlace: (() => void) | null;
  error: string | null;
  copy: typeof firstNoteCopy;
};

/**
 * Whatever ends the writing keeps the words: Save, the popup closed or left for the chat, the app or
 * the tab left (there the field is still open on the way back). Only Cancel takes them back.
 */
export function useFirstNote(contactId: Uuid, onDone?: () => void): FirstNoteModel {
  const contact = useNetworkQuery().data?.find((c) => c.id === contactId);
  const { value, save } = useNote(contactId, contact?.note ?? null);
  const { last, remember } = useLastPlace();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [step, setStep] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [openedAt] = useState(() => Date.now());
  /** The words of this field that are kept already, without a press on Save. */
  const kept = useRef('');

  const hand = async (words: string) => {
    if (words === kept.current) return;
    const before = kept.current;
    kept.current = words;
    try {
      await save(words);
    } catch (e) {
      if (kept.current === words) kept.current = before;
      throw e;
    }
    const place = placeIn(words);
    if (place) remember({ text: place, at: Date.now(), contactId });
  };
  const keep = async (words: string) => {
    if (!words || step !== 'idle') return;
    setStep('saving');
    setError(null);
    try {
      await hand(words);
      setStep('saved');
      onDone?.();
    } catch (e) {
      setStep('idle');
      setError(errorText(e, 'person'));
    }
  };

  const leave = useRef(() => {});
  useLayoutEffect(() => {
    leave.current = () => {
      if (open && step === 'idle') void hand(tidy(text)).catch(() => undefined);
    };
  });
  useEffect(() => {
    const app = AppState.addEventListener('change', (now) => {
      if (now !== 'active') leave.current();
    });
    return () => {
      app.remove();
      leave.current();
    };
  }, []);

  const place = placeFor(last, contactId, openedAt);
  return {
    state: step === 'idle' && value && !open ? 'hidden' : step,
    open,
    start: () => setOpen(true),
    text,
    setText,
    maxLength: NOTE_MAX,
    canSave: tidy(text) !== '',
    save: () => void keep(tidy(text)),
    cancel: () => {
      setOpen(false);
      setText('');
      setError(null);
      void hand('').catch(() => undefined);
    },
    samePlace: place ? () => void keep(place) : null,
    error,
    copy: firstNoteCopy,
  };
}
