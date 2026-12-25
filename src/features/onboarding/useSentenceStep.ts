// The sentence step: tap a few topics, or say it in your own words. Nothing is saved before the
// tags step's "Looks right".
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useSession } from '@/features/auth/session';
import { bioFromSpeech, prefetchBioTags } from '@/features/profile/suggest';
import { env } from '@/lib/env';
import { lookFromId } from '@/lib/look';
import { nav, routes } from '@/lib/nav';
import { queryClient } from '@/lib/query';
import { queryKeys } from '@/lib/queryKeys';
import { cutAtWord, useSpeechInput } from '@/lib/speech';
import { useStore } from '@/lib/store';
import { formatTag } from '@/lib/tags';

import { aboutLaterStore, aboutStore, onboardingDraft } from './about';
import { MAX_SENTENCE, TOPICS, capSentence, draftSentence, laterAgain, onboardingCopy, sentenceReady, togglePick } from './model';

/** Step 2 of 3 after the name; 1 of 2 for someone who connected first. */
export function useSteps(second: boolean): { step: number; of: number } {
  const [first] = useState(() => aboutStore.get() === 'connection');
  return first ? { step: second ? 2 : 1, of: 2 } : { step: second ? 3 : 2, of: 3 };
}

let ending: string = routes.meet;

/** Where the steps end: on Meet for the first person to meet, or back with the people already met. */
export function leaveAbout(): void {
  const people = queryClient.getQueryData<readonly unknown[]>(queryKeys.network)?.length ?? 0;
  ending = aboutStore.get() === 'connection' && people > 0 ? routes.network : routes.meet;
  aboutStore.reset();
  onboardingDraft.reset();
  // The tabs are below these steps when the connection came first: go back to them, not to new ones.
  nav.dismissTo(ending);
}

/**
 * For the screens of the two steps: a browser's Back can open one again after the person was done.
 * An empty step would then write over their sentence and tags, so it goes on to where they were.
 */
export function useOnlyWhileDue(): void {
  useFocusEffect(
    useCallback(() => {
      let here = true;
      // A page loaded on the step itself knows only after the device was read.
      void aboutStore.ready.then(() => {
        if (here && aboutStore.get() === null && !env.devSession) nav.dismissTo(ending);
      });
      return () => {
        here = false;
      };
    }, []),
  );
}

/**
 * `topics` (`picked`, `toggle()`): they write the sentence until the person writes their own;
 * from then on they only become tags. The field: `value`, `setValue`, `speech` (the mic: the
 * words land as they were said, or tidied by the AI for someone who said yes to it). `error`, over
 * the button, after `next()` with nothing to go on. `later()` leaves, `waits` says where it waits,
 * and it is asked once more the next day (useAboutAgain.ts).
 */
export function useSentenceStep() {
  const { profile, userId } = useSession();
  const client = useQueryClient();
  const draft = useStore(onboardingDraft);
  const steps = useSteps(false);
  const [pressed, setPressed] = useState(false);
  const copy = onboardingCopy.sentence;
  const value = draftSentence(draft);
  const ai = profile?.ai_enabled === true;

  const setValue = (text: string) =>
    // Everything rubbed out: the topics that wrote it go too, or they would write it again.
    onboardingDraft.set((d) => (text === '' ? { ...d, sentence: '', picks: [] } : { ...d, sentence: capSentence(text) }));
  const speech = useSpeechInput({
    onResult: setValue,
    tidy: ai ? (words) => bioFromSpeech(client, words) : async (words) => cutAtWord(words, MAX_SENTENCE),
  });
  const ready = sentenceReady(value);

  return {
    title: copy.title,
    steps,
    face: profile?.avatar ?? lookFromId(userId),
    chipsLabel: copy.chips,
    topics: TOPICS.map((tag) => ({
      tag,
      label: formatTag(tag),
      picked: draft.picks.includes(tag),
      toggle: () => onboardingDraft.set((d) => ({ ...d, picks: togglePick(d.picks, tag) })),
    })),
    fieldLabel: copy.fieldLabel,
    placeholder: copy.placeholder,
    value,
    setValue,
    maxLength: MAX_SENTENCE,
    hint: copy.hint,
    error: pressed && !ready ? copy.missing : null,
    speech,
    continueLabel: onboardingCopy.continue,
    next: () => {
      // The mic writes into the field until it is done; the button waits with it.
      if (speech.busy) return;
      setPressed(true);
      if (!ready) return;
      // Asked now, the AI's tags are often there on the next step.
      if (ai && sentenceReady(draft.sentence)) prefetchBioTags(client, draft.sentence);
      nav.push(routes.tags);
    },
    laterLabel: onboardingCopy.later,
    later: () => {
      aboutLaterStore.set((before) => laterAgain(before, Date.now()));
      leaveAbout();
    },
    waits: copy.waits,
  };
}
