// The tags step: what people see and what they find me by. "Looks right" saves the sentence and
// the tags on the profile. The AI is asked here for the first time, for a sentence in the person's
// own words, and the step is whole without it.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { useSession } from '@/features/auth/session';
import { useAddTag, type AddTagModel } from '@/features/profile/me/hooks';
import { editableTags } from '@/features/profile/model';
import { useBioTags } from '@/features/profile/suggest';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { useIsOnline } from '@/lib/online';
import { queryKeys } from '@/lib/queryKeys';
import { useStore } from '@/lib/store';
import { suggestTagsFromText } from '@/lib/tagSuggest';
import { formatTag, MAX_TAGS } from '@/lib/tags';

import { onboardingDraft } from './about';
import { draftSentence, draftTags, moreTags, onboardingCopy, sentenceReady, tagsReady } from './model';
import { leaveAbout, useSteps } from './useSentenceStep';

function sameList(a: readonly string[] | null, b: readonly string[] | null): boolean {
  return a === b || (a !== null && b !== null && a.length === b.length && a.every((t, i) => t === b[i]));
}

/**
 * The person as others see them (`face`, `name`, `sentence`, `tags` with `remove()`), `more` (one
 * tap adds it), `openAddTag()` to type one; `said` is spoken after a tap on either. `ai`: the one
 * question about AI, only while it was never answered; `aiNote` while it works and what came of it,
 * until the person goes on with the list. `finish()`; without a tag it says why not (`error`). What
 * went wrong is gone with the next thing the person does, and when the phone is online again.
 */
export function useTagsStep() {
  const { userId, profile } = useSession();
  const client = useQueryClient();
  const draft = useStore(onboardingDraft);
  const steps = useSteps(true);
  const [popup, setPopup] = useState<'addTag' | null>(null);
  const [pressed, setPressed] = useState(false);
  const [askedNow, setAskedNow] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const copy = onboardingCopy.tags;

  const own = sentenceReady(draft.sentence);
  const sentence = draftSentence(draft);
  const choice = profile?.ai_enabled ?? null;
  const { ai, pending } = useBioTags(draft.sentence, own && choice === true);
  const local = useMemo(() => (own ? suggestTagsFromText(draft.sentence, { max: 6 }) : []), [own, draft.sentence]);
  const drafted = draftTags(draft, sentence, ai, local);
  const tags = drafted.tags;

  // Keep what is shown in the draft, so a restart shows the same list.
  useEffect(() => {
    const d = onboardingDraft.get();
    if (!sameList(d.tags, drafted.tags) || d.tagsFrom !== drafted.tagsFrom || d.tagsEdited !== drafted.tagsEdited) {
      onboardingDraft.set((cur) => ({ ...cur, ...drafted }));
    }
  });

  const answerAi = useMutation({
    mutationFn: (on: boolean) => api.setAiEnabled(on),
    onSuccess: (next, on) => {
      setAskedNow(on);
      client.setQueryData(queryKeys.myProfile(userId), next);
    },
  });
  const finish = useMutation({
    mutationFn: () => api.updateProfile({ bio: tidy(sentence), tags }),
    onSuccess: (next) => {
      client.setQueryData(queryKeys.myProfile(userId), next);
      leaveAbout();
    },
  });

  const { reset: forgetFinish } = finish;
  const { reset: forgetAnswer } = answerAi;
  const online = useIsOnline();
  useEffect(() => {
    if (!online) return;
    forgetFinish();
    forgetAnswer();
  }, [online, forgetFinish, forgetAnswer]);
  /** The person goes on: what was said about the last thing is over. */
  const goOn = () => {
    if (finish.isError) forgetFinish();
    if (answerAi.isError) forgetAnswer();
    if (!pending) setAskedNow(false);
  };
  const edit = (next: string[], words: string) => {
    // Saved as it is now: a change during the save would be lost with the draft.
    if (finish.isPending) return;
    goOn();
    setSaid(words);
    onboardingDraft.set((d) => ({ ...d, tags: next, tagsFrom: drafted.tagsFrom, tagsEdited: true }));
  };
  const answer = (on: boolean) => {
    goOn();
    answerAi.mutate(on);
  };
  const full = tags.length >= MAX_TAGS;
  const failed = finish.error ?? answerAi.error;

  return {
    title: copy.title,
    steps,
    face: profile?.avatar ?? 0,
    name: profile?.first_name ?? '',
    sentence,
    tags: editableTags(tags).map((t) => ({ ...t, remove: () => edit(tags.filter((x) => x !== t.tag), copy.removed(formatTag(t.tag))) })),
    moreLabel: copy.suggested,
    more: full ? [] : moreTags(tags, ai, local).map((tag) => ({ tag, add: () => edit([...tags, tag], copy.added(formatTag(tag))) })),
    said,
    openAddTag: full
      ? null
      : () => {
          goOn();
          setPopup('addTag');
        },
    ai:
      own && choice === null
        ? {
            title: copy.askAiTitle,
            question: copy.askAi,
            yes: { label: copy.askAiYes, pending: answerAi.isPending && answerAi.variables, onPress: () => answer(true) },
            no: { label: copy.askAiNo, pending: answerAi.isPending && !answerAi.variables, onPress: () => answer(false) },
          }
        : null,
    aiNote: !askedNow ? null : pending ? copy.asking : ai && ai.length > 0 ? copy.asked : copy.noAi,
    finishLabel: copy.finish,
    finishing: finish.isPending,
    finish: () => {
      if (finish.isPending) return;
      goOn();
      setPressed(true);
      // The words are gone (a reload after signing in as someone else): ask for them again.
      if (!sentenceReady(sentence)) return nav.replace(routes.sentence);
      if (tagsReady(tags)) finish.mutate();
    },
    error: failed ? errorText(failed, 'profile') : pressed && !tagsReady(tags) ? copy.missing : null,
    backLabel: onboardingCopy.back,
    back: () => nav.back(routes.sentence),
    popup,
    closePopup: () => setPopup(null),
  };
}

/** "Add a tag" over the tags step: edits the draft. */
export function useOnboardingAddTag({ onClose }: { onClose: () => void }): AddTagModel {
  const draft = useStore(onboardingDraft);
  return useAddTag({
    tags: draft.tags ?? [],
    sentence: draft.sentence,
    save: (tags) => onboardingDraft.set((d) => ({ ...d, tags, tagsEdited: true })),
    onClose,
  });
}
