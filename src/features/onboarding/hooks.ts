// Onboarding: first name, one sentence, tags. Nothing is saved on the server until
// "Looks right": the draft lives on this device (it survives an app restart) and becomes the
// profile row in one call. The gate then opens Meet ("Meet your first person.").
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useNameStep()       Step 1 (02). { step "Step 1 of 3", title, fieldLabel "First name",
//                     value (prefilled from Apple or Google), setValue, hint "First name
//                     only.", maxLength, continueLabel, canContinue, next(), backLabel,
//                     back() (signs out: frame 02's Back goes to Sign in) }.
// useSentenceStep()   Step 2 (03). { step, title, fieldLabel, value, setValue, hint "One
//                     sentence is enough.", maxLength, continueLabel, canContinue, next(),
//                     backLabel, back(), speech (voice input: <Field speech={m.speech}>;
//                     Continue waits while it listens or tidies) }.
// useTagsStep()       Step 3 (04). { step, title, tags (EditableTagVM & { remove() }:
//                     TagChip onRemove), canAddTag, openAddTag(), caption "Drafted from your
//                     sentence.", finishLabel "Looks right", canFinish, finishing, error,
//                     finish(), backLabel, back(), popup ('addTag' | null), closePopup() }.
//                     The tags show at once (drafted on the device) and are replaced by the
//                     AI's if they arrive before the person edits them. Nothing to render
//                     for that.
// useOnboardingAddTag({ onClose })  Add a tag over step 3 (the popup of frame 44):
//                     AddTagModel, as useProfileAddTag in src/features/profile/hooks.ts.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { firstNameFrom } from '@/features/auth/model';
import { applePrefillStore } from '@/features/auth/prefill';
import { useSession } from '@/features/auth/session';
import { signOut } from '@/features/auth/signIn';
import { useAddTag, type AddTagModel, type EditableTagVM } from '@/features/profile/hooks';
import { editableTags } from '@/features/profile/model';
import { bioFromSpeech, prefetchBioTags, useBioTags } from '@/features/profile/suggest';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { useSpeechInput, type SpeechInput } from '@/lib/speech';
import { createStore, useStore } from '@/lib/store';
import { suggestTagsFromText } from '@/lib/tagSuggest';
import { MAX_TAGS } from '@/lib/tags';

import {
  EMPTY_DRAFT,
  MAX_FIRST_NAME,
  MAX_SENTENCE,
  capFirstName,
  capSentence,
  draftTags,
  nameReady,
  onboardingCopy,
  sentenceReady,
  tagsReady,
  type OnboardingDraft,
} from './model';

/** The draft, per device, cleared on sign out and once the profile exists. */
export const onboardingDraft = createStore<OnboardingDraft>(EMPTY_DRAFT, { persistKey: 'onboarding-draft' });

export type NameStepModel = {
  step: string;
  title: string;
  fieldLabel: string;
  value: string;
  setValue: (text: string) => void;
  hint: string;
  maxLength: number;
  continueLabel: string;
  canContinue: boolean;
  next: () => void;
  backLabel: string;
  back: () => void;
};

export function useNameStep(): NameStepModel {
  const { session } = useSession();
  const draft = useStore(onboardingDraft);
  const apple = useStore(applePrefillStore);
  const value = draft.firstName ?? firstNameFrom(apple, session?.user);
  return {
    ...onboardingCopy.name,
    value,
    setValue: (text) => onboardingDraft.set((d) => ({ ...d, firstName: capFirstName(text) })),
    maxLength: MAX_FIRST_NAME,
    continueLabel: onboardingCopy.continue,
    canContinue: nameReady(value),
    next: () => {
      if (!nameReady(value)) return;
      onboardingDraft.set((d) => ({ ...d, firstName: tidy(value) }));
      nav.push(routes.sentence);
    },
    backLabel: onboardingCopy.back,
    // Step 1's Back is Sign in (frame 02): sign out; the gate shows Sign in.
    back: () => void signOut(),
  };
}

export type SentenceStepModel = {
  step: string;
  title: string;
  fieldLabel: string;
  value: string;
  setValue: (text: string) => void;
  hint: string;
  maxLength: number;
  continueLabel: string;
  canContinue: boolean;
  next: () => void;
  backLabel: string;
  back: () => void;
  /** Voice input (F5): the mic in the field. Pass to <Field speech>. */
  speech: SpeechInput;
};

export function useSentenceStep(): SentenceStepModel {
  const client = useQueryClient();
  const draft = useStore(onboardingDraft);
  const setValue = (text: string) => onboardingDraft.set((d) => ({ ...d, sentence: capSentence(text) }));
  // The spoken words, tidied (or cut to 120), land in the draft like typing. Nothing reaches
  // the server before "Looks right".
  const speech = useSpeechInput({ onResult: setValue, tidy: (words) => bioFromSpeech(client, words) });
  const ready = sentenceReady(draft.sentence) && !speech.busy;
  return {
    ...onboardingCopy.sentence,
    value: draft.sentence,
    setValue,
    maxLength: MAX_SENTENCE,
    continueLabel: onboardingCopy.continue,
    canContinue: ready,
    next: () => {
      if (!ready) return;
      // Ask the AI now, so step 3 often has its tags on arrival.
      prefetchBioTags(client, draft.sentence);
      nav.push(routes.tags);
    },
    backLabel: onboardingCopy.back,
    back: () => nav.back(routes.name),
    speech,
  };
}

export type TagsStepModel = {
  step: string;
  title: string;
  tags: (EditableTagVM & { remove: () => void })[];
  canAddTag: boolean;
  openAddTag: () => void;
  caption: string;
  finishLabel: string;
  canFinish: boolean;
  finishing: boolean;
  error: string | null;
  finish: () => void;
  backLabel: string;
  back: () => void;
  popup: 'addTag' | null;
  closePopup: () => void;
  /** The AI is still drafting. Nothing to show for it; for tests and the harness. */
  drafting: boolean;
};

function sameList(a: readonly string[] | null, b: readonly string[] | null): boolean {
  return a === b || (a !== null && b !== null && a.length === b.length && a.every((t, i) => t === b[i]));
}

export function useTagsStep(): TagsStepModel {
  const { userId, session } = useSession();
  const client = useQueryClient();
  const draft = useStore(onboardingDraft);
  const apple = useStore(applePrefillStore);
  const [popup, setPopup] = useState<'addTag' | null>(null);
  const { ai, pending } = useBioTags(draft.sentence);
  const local = useMemo(() => suggestTagsFromText(draft.sentence, { max: 6 }), [draft.sentence]);
  const drafted = draftTags(draft, draft.sentence, ai, local);
  const tags = drafted.tags;

  // Keep what is shown in the draft, so a restart shows the same list.
  useEffect(() => {
    const d = onboardingDraft.get();
    if (!sameList(d.tags, drafted.tags) || d.tagsFrom !== drafted.tagsFrom || d.tagsEdited !== drafted.tagsEdited) {
      onboardingDraft.set((cur) => ({ ...cur, ...drafted }));
    }
  });

  const finish = useMutation({
    mutationFn: () => {
      const firstName = tidy(draft.firstName ?? firstNameFrom(apple, session?.user));
      return api.updateProfile({ first_name: firstName, bio: tidy(draft.sentence), tags });
    },
    onSuccess: (profile) => {
      // The profile row exists: the gate leaves onboarding for Meet.
      client.setQueryData(queryKeys.myProfile(userId), profile);
      onboardingDraft.reset();
    },
  });

  const edit = (next: string[]) =>
    onboardingDraft.set((d) => ({ ...d, tags: next, tagsFrom: drafted.tagsFrom, tagsEdited: true }));

  return {
    ...{ step: onboardingCopy.tags.step, title: onboardingCopy.tags.title },
    tags: editableTags(tags).map((t) => ({ ...t, remove: () => edit(tags.filter((x) => x !== t.tag)) })),
    canAddTag: tags.length < MAX_TAGS,
    openAddTag: () => setPopup('addTag'),
    caption: onboardingCopy.tags.caption,
    finishLabel: onboardingCopy.tags.finish,
    canFinish: tagsReady(tags) && !finish.isPending,
    finishing: finish.isPending,
    error: finish.error ? errorText(finish.error, 'profile') : null,
    finish: () => {
      if (finish.isPending || !tagsReady(tags)) return;
      const firstName = draft.firstName ?? firstNameFrom(apple, session?.user);
      // The draft lost its first name (a restart straight onto this step): ask again.
      if (!nameReady(firstName)) return nav.replace(routes.name);
      if (!sentenceReady(draft.sentence)) return nav.replace(routes.sentence);
      finish.mutate();
    },
    backLabel: onboardingCopy.back,
    back: () => nav.back(routes.sentence),
    popup,
    closePopup: () => setPopup(null),
    drafting: pending && !drafted.tagsEdited,
  };
}

/** "Add a tag" over step 3: edits the draft. */
export function useOnboardingAddTag({ onClose }: { onClose: () => void }): AddTagModel {
  const draft = useStore(onboardingDraft);
  return useAddTag({
    tags: draft.tags ?? [],
    sentence: draft.sentence,
    save: (tags) => {
      onboardingDraft.set((d) => ({ ...d, tags, tagsFrom: tidy(d.sentence), tagsEdited: true }));
    },
    onClose,
  });
}
