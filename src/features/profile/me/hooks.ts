// Your profile and its three edits (frames 14, 62; popups 43 to 45). Everything that is not
// about you (notifications, privacy, appearance, account) is in src/features/settings/hooks.ts.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useMyProfileScreen()       Your profile (14, 62). { title, backLabel, back(), face, name,
//   changeAvatarLabel, openAvatar(), sentenceLabel, sentence ({ text, empty }: <EditCard
//   text onPress={openSentence}>), tagsLabel, tags (EditableTagVM & { remove() }: TagChip
//   tone "outline" onRemove), canAddTag (false at 12 tags: hide the AddChip), openAddTag(),
//   said (what a screen reader hears after a tag went), error (a failed tag removal, or null:
//   StatusText), settings ({ label, caption, open() }: the
//   row at the foot), popup ('avatar' | 'sentence' | 'addTag' | null), closePopup() }.
// useAvatarPicker({ onClose })      Pick your monster (43). { title, body, value, select(look)
//   (AvatarGrid and WearGrid value/onChange), monstersLabel, wearLabel, saveLabel, canSave,
//   saving, error, save(), closeLabel }.
// useEditSentence({ onClose })      Edit your sentence (45). { title, fieldLabel, value,
//   setValue, hint, counter ("68 / 120": Field showCount uses maxLength), maxLength,
//   saveLabel, canSave, saving, error, save(), closeLabel, speech (voice input: <Field
//   speech={m.speech}>; Save waits while it listens or tidies) }.
// useProfileAddTag({ onClose })     Add a tag on Your profile (44). See AddTagModel below.
// useAddTag({ tags, sentence, save, onClose })  The same popup for any tag list (onboarding
//   step 3: useOnboardingAddTag in src/features/onboarding/hooks.ts). AddTagModel: { title, fieldLabel, value,
//   setValue, suggestionsLabel, suggestions ({ tag, label, add() }: TagChip onPress; one tap
//   adds it and closes), submitLabel "Add tag", canSubmit, saving, error, submit(), closeLabel }.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { useSession } from '@/features/auth/session';
import { useNotificationAccess } from '@/features/push/hooks';
import type { MyProfile, UpdateProfileInput } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { useSpeechInput, type SpeechInput } from '@/lib/speech';
import { suggestTagsFromText } from '@/lib/tagSuggest';
import { MAX_TAGS, formatTag } from '@/lib/tags';

import {
  MAX_SENTENCE,
  addTagCopy,
  avatarCopy,
  capTagInput,
  checkNewTag,
  editableTags,
  mergeTagEdit,
  profileCopy,
  sentenceCard,
  sentenceCopy,
  sentenceCounter,
  suggestionList,
  type EditableTagVM,
} from '../model';
import { bioFromSpeech, useBioTags } from '../suggest';

export type { EditableTagVM } from '../model';

// ── Saving my profile ─────────────────────────────────────────────────────────────────────

/**
 * update_profile with the change shown at once. One scope, so quick edits (two tag
 * removals) reach the server in order. On failure the old profile comes back.
 * A tag edit carries `base` (the list it was made on): the save reads my profile first and
 * applies the edit to the server's list (mergeTagEdit), so tags changed on another device
 * since this one loaded are not overwritten. The cost is one read per tag edit.
 */
function useSaveProfile() {
  const { userId } = useSession();
  const client = useQueryClient();
  const key = queryKeys.myProfile(userId);
  return useMutation({
    scope: { id: 'update-profile' },
    mutationFn: async ({ base, ...input }: UpdateProfileInput & { base?: readonly string[] }) => {
      if (input.tags !== undefined && base) {
        const fresh = await api.getMyProfile();
        if (fresh) return api.updateProfile({ ...input, tags: mergeTagEdit(fresh.tags, base, input.tags) });
      }
      return api.updateProfile(input);
    },
    onMutate: (input) => {
      const previous = client.getQueryData<MyProfile | null>(key);
      if (previous) {
        client.setQueryData<MyProfile>(key, {
          ...previous,
          ...(input.avatar !== undefined ? { avatar: input.avatar } : {}),
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
          ...(input.bio !== undefined ? { bio: input.bio || null } : {}),
          ...(input.first_name !== undefined ? { first_name: input.first_name } : {}),
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSuccess: (profile, input) => {
      client.setQueryData(key, profile);
      // My face and name appear in chat lists and chat headers.
      if (input.avatar !== undefined || input.first_name !== undefined) {
        void client.invalidateQueries({ queryKey: queryKeys.chats });
        void client.invalidateQueries({ queryKey: queryKeys.conversationAll });
      }
    },
  });
}

// ── Your profile ──────────────────────────────────────────────────────────────────────────

export type ProfilePopup = 'avatar' | 'sentence' | 'addTag' | null;

export type MyProfileModel = {
  title: string;
  backLabel: string;
  back: () => void;
  face: number;
  name: string;
  changeAvatarLabel: string;
  openAvatar: () => void;
  sentenceLabel: string;
  sentence: { text: string; empty: boolean };
  openSentence: () => void;
  tagsLabel: string;
  tags: (EditableTagVM & { remove: () => void })[];
  canAddTag: boolean;
  openAddTag: () => void;
  /** "Hiring removed", for a screen reader. */
  said: string | null;
  error: string | null;
  /** The row at the foot that opens Settings: everything here that is not about you. */
  settings: { label: string; caption: string; open: () => void };
  popup: ProfilePopup;
  closePopup: () => void;
};

export function useMyProfileScreen(): MyProfileModel {
  const { profile } = useSession();
  const save = useSaveProfile();
  const [popup, setPopup] = useState<ProfilePopup>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { access } = useNotificationAccess();
  const tags = profile?.tags ?? [];

  return {
    title: profileCopy.title,
    backLabel: profileCopy.back,
    back: () => nav.back(routes.network),
    face: profile?.avatar ?? 0,
    name: profile?.first_name ?? '',
    changeAvatarLabel: profileCopy.changeAvatar,
    openAvatar: () => setPopup('avatar'),
    sentenceLabel: profileCopy.sentenceLabel,
    sentence: sentenceCard(profile),
    openSentence: () => setPopup('sentence'),
    tagsLabel: profileCopy.tagsLabel,
    tags: editableTags(tags).map((t) => ({
      ...t,
      // Removes at once, no confirm (TagChip contract).
      remove: () => {
        setSaid(profileCopy.tagRemoved(t.label));
        // It is back then, and `error` says so.
        save.mutate({ tags: tags.filter((x) => x !== t.tag), base: tags }, { onError: () => setSaid(null) });
      },
    })),
    canAddTag: tags.length < MAX_TAGS,
    openAddTag: () => setPopup('addTag'),
    said,
    error: save.error ? errorText(save.error, 'profile') : null,
    settings: {
      label: profileCopy.settings,
      caption: access === 'none' ? profileCopy.settingsCaptionQuiet : profileCopy.settingsCaption,
      open: () => nav.push(routes.settings),
    },
    popup,
    closePopup: () => setPopup(null),
  };
}

export type AvatarPickerModel = {
  title: string;
  body: string;
  /** The group of eight, spoken. */
  monstersLabel: string;
  /** Over the things, and the name of their group. */
  wearLabel: string;
  /** A look, 0 to 79: the monster and what it wears. */
  value: number;
  select: (look: number) => void;
  saveLabel: string;
  canSave: boolean;
  saving: boolean;
  error: string | null;
  save: () => void;
  closeLabel: string;
};

export function useAvatarPicker({ onClose }: { onClose: () => void }): AvatarPickerModel {
  const { profile } = useSession();
  const save = useSaveProfile();
  const current = profile?.avatar ?? 0;
  const [value, setValue] = useState(current);
  return {
    title: avatarCopy.title,
    body: avatarCopy.body,
    monstersLabel: avatarCopy.monsters,
    wearLabel: avatarCopy.wear,
    value,
    select: setValue,
    saveLabel: avatarCopy.save,
    canSave: !save.isPending,
    saving: save.isPending,
    error: save.error ? errorText(save.error, 'profile') : null,
    save: () => {
      if (save.isPending) return;
      if (value === current) return onClose();
      save.mutate(
        { avatar: value },
        {
          onSuccess: () => {
            haptics.success();
            onClose();
          },
        },
      );
    },
    closeLabel: avatarCopy.close,
  };
}

export type EditSentenceModel = {
  title: string;
  fieldLabel: string;
  value: string;
  setValue: (text: string) => void;
  hint: string;
  counter: string;
  maxLength: number;
  saveLabel: string;
  canSave: boolean;
  saving: boolean;
  error: string | null;
  save: () => void;
  closeLabel: string;
  /** Voice input (F5): the mic in the field. Pass to <Field speech>. */
  speech: SpeechInput;
};

/** One sentence: no line breaks, at most 120 characters. */
export function capSentence(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').slice(0, MAX_SENTENCE);
}

export function useEditSentence({ onClose }: { onClose: () => void }): EditSentenceModel {
  const { profile } = useSession();
  const client = useQueryClient();
  const save = useSaveProfile();
  const current = profile?.bio ?? '';
  const [value, setValue] = useState(current);
  // The spoken words, tidied (or cut to 120), replace the field's text. Saved only by Save.
  const speech = useSpeechInput({
    onResult: (text) => setValue(capSentence(text)),
    tidy: (words) => bioFromSpeech(client, words),
  });
  return {
    title: sentenceCopy.title,
    fieldLabel: sentenceCopy.fieldLabel,
    value,
    setValue: (text) => setValue(capSentence(text)),
    hint: sentenceCopy.hint,
    counter: sentenceCounter(value),
    maxLength: MAX_SENTENCE,
    saveLabel: sentenceCopy.save,
    canSave: !save.isPending && !speech.busy,
    saving: save.isPending,
    error: save.error ? errorText(save.error, 'sentence') : null,
    save: () => {
      if (save.isPending || speech.busy) return;
      const next = tidy(value);
      if (next === tidy(current)) return onClose();
      // '' clears the sentence (update_profile).
      save.mutate(
        { bio: next },
        {
          onSuccess: () => {
            haptics.success();
            onClose();
          },
        },
      );
    },
    closeLabel: sentenceCopy.close,
    speech,
  };
}

// ── Add a tag (profile and onboarding) ────────────────────────────────────────────────────

export type AddTagModel = {
  title: string;
  fieldLabel: string;
  value: string;
  setValue: (text: string) => void;
  suggestionsLabel: string;
  /** Empty: hide the "Suggested from your sentence" label too. */
  suggestions: { tag: string; label: string; add: () => void }[];
  submitLabel: string;
  canSubmit: boolean;
  saving: boolean;
  error: string | null;
  submit: () => void;
  closeLabel: string;
};

export function useAddTag(options: {
  tags: readonly string[];
  sentence: string;
  /** Store the new list. May return a promise (profile) or nothing (onboarding draft). */
  save: (tags: string[]) => Promise<unknown> | void;
  onClose: () => void;
}): AddTagModel {
  const { tags, sentence, save, onClose } = options;
  const [value, setValueRaw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { ai } = useBioTags(sentence);
  const fallback = useMemo(() => suggestTagsFromText(sentence, { max: 6, exclude: tags }), [sentence, tags]);
  const suggested = suggestionList(ai, fallback, tags);
  const full = tags.length >= MAX_TAGS;

  const add = (tag: string) => {
    if (saving) return;
    const result = save([...tags, tag]);
    if (!result) return onClose();
    setSaving(true);
    setError(null);
    Promise.resolve(result)
      .then(() => onClose())
      .catch((e: unknown) => setError(errorText(e, 'profile')))
      .finally(() => setSaving(false));
  };

  return {
    title: addTagCopy.title,
    fieldLabel: addTagCopy.fieldLabel,
    value,
    setValue: (text) => {
      setValueRaw(capTagInput(text));
      setError(null);
    },
    suggestionsLabel: addTagCopy.suggestionsLabel,
    suggestions: full
      ? []
      : suggested.map((tag) => ({ tag, label: formatTag(tag), add: () => add(tag) })),
    submitLabel: addTagCopy.submit,
    canSubmit: !saving,
    saving,
    error: error ?? (full ? addTagCopy.tooMany : null),
    submit: () => {
      const check = checkNewTag(value, tags);
      if (check.tag) return add(check.tag);
      setError(check.error ?? addTagCopy.missing);
    },
    closeLabel: addTagCopy.close,
  };
}

/** Add a tag on Your profile (44): saves straight to my profile. */
export function useProfileAddTag({ onClose }: { onClose: () => void }): AddTagModel {
  const { profile } = useSession();
  const save = useSaveProfile();
  const current = profile?.tags ?? [];
  return useAddTag({
    tags: current,
    sentence: profile?.bio ?? '',
    save: (tags) => save.mutateAsync({ tags, base: current }).then(() => haptics.success()),
    onClose,
  });
}
