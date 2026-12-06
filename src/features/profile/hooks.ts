// Your profile and its three edits, a connection's profile, an introduced contact.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useMyProfileScreen()       Your profile (14, 62). { title, backLabel, back(), face, name,
//   changeAvatarLabel, openAvatar(), sentenceLabel, sentence ({ text, empty }: <EditCard
//   text onPress={openSentence}>), tagsLabel, tags (EditableTagVM & { remove() }: TagChip
//   tone "outline" onRemove), canAddTag (false at 12 tags: hide the AddChip), openAddTag(),
//   error (a failed tag removal, or null), appearance ({ label, segments, value, select(key) }:
//   <SegmentedControl kind="choice">, full width under the tags, Light, Dark, System), signInMethod ({ label, caption,
//   mark ('google' | 'apple': SettingRow glyph; 'email': icons.signInEmail) }), blocked ({ label
//   "Blocked", count ("2"; null: no row), open() }: the row under the sign-in method, F7),
//   signOutLabel, signOut(), signingOut, deleteAccountLabel, openDeleteAccount() (the last row:
//   icons.deleteAccount, danger), popup ('avatar' | 'sentence' | 'addTag' | 'deleteAccount' |
//   null), closePopup() }.
// useDeleteAccount({ onClose })     Delete account confirm (not drawn; pattern of 40).
//   { title, body, confirmLabel, cancelLabel, confirm(), pending, error } for <ConfirmPopup>.
//   Needs the server, never queued: offline it fails at once with the offline line. On
//   success it closes and signs out on this device; the gate shows Sign in.
// useAvatarPicker({ onClose })      Pick your monster (43). { title, body, value, select(face)
//   (AvatarGrid value/onChange), saveLabel, canSave, saving, error, save(), closeLabel }.
// useEditSentence({ onClose })      Edit your sentence (45). { title, fieldLabel, value,
//   setValue, hint, counter ("68 / 120": Field showCount uses maxLength), maxLength,
//   saveLabel, canSave, saving, error, save(), closeLabel, speech (voice input: <Field
//   speech={m.speech}>; Save waits while it listens or tidies) }.
// useProfileAddTag({ onClose })     Add a tag on Your profile (44). See AddTagModel below.
// useAddTag({ tags, sentence, save, onClose })  The same popup for any tag list (onboarding
//   step 3: useOnboardingAddTag in src/features/onboarding/hooks.ts). AddTagModel: { title, fieldLabel, value,
//   setValue, suggestionsLabel, suggestions ({ tag, label, add() }: TagChip onPress; one tap
//   adds it and closes), submitLabel "Add tag", canSubmit, saving, error, submit(), closeLabel }.
// usePerson(id)              Connection profile (11, 12, 60; menu 38, report 39, block 40).
//   { status ('loading' | 'ready' | 'unavailable' | 'error'; 'unavailable' for a person I
//   may not see (also right after I blocked them, whatever is cached) and for an id that is
//   not a uuid, with no request), error ("This person isn't in your network." when
//   unavailable), retry() ("Try again" after a failed load), backLabel, back(),
//   moreLabel, person (PersonVM: firstName, face, metLine, bio, bioLabel ("Come to Sam for", the title above bio), tags (TagChip tone),
//   note (NoteCard), askLabel, messageLabel) or null, message(), messagePending, openAsk(),
//   askTarget (for the Ask popup: useAskPopup(askTarget, { onClose: closePopup })), popup
//   ('menu' | 'ask' | 'report' | 'block' | 'remove' | null), openMenu(), closePopup(), menu
//   (profileMenuCopy + openRemove(), openReport(), openBlock()), safetyPerson (for useReport,
//   useBlock, useRemoveConnection), onBlocked() and onRemoved() (pass to them: back to the
//   screen underneath, Network when there is none, F6 and F20) }. person.canIntroduce false:
//   no NoteCard and no "Ask Sam for help" (F19).
//   An introduced contact's id goes to /intro/<id> by itself.
// useIntroducedContact(id)   Introduced contact (27, 34, 63). { status, error, retry() (all
//   three as in usePerson), backLabel,
//   back(), contact (IntroducedVM: firstName, face, introducedLine, tags, note,
//   openChatLabel) or null, openChat() }. Avatar weakTie, size xl. A met contact's id goes
//   to /person/<id> by itself.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { signInMethodLine, signInProvider, type SignInProvider } from '@/features/auth/model';
import { useSession } from '@/features/auth/session';
import { signOut } from '@/features/auth/signIn';
import { useOpenDirectChat } from '@/features/chat/open';
import type { AskTarget } from '@/features/network/model';
import { useNetworkQuery } from '@/features/network/queries';
import { useBlockedCount, type SafetyPerson } from '@/features/safety/hooks';
import { profileMenuCopy } from '@/features/safety/model';
import type { ContactProfile, MyProfile, UpdateProfileInput } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { isRouteId } from '@/lib/routes';
import { useSpeechInput, type SpeechInput } from '@/lib/speech';
import { suggestTagsFromText } from '@/lib/tagSuggest';
import { MAX_TAGS, formatTag } from '@/lib/tags';
import { setThemePreference, useThemePreference, type ThemePreference } from '@/theme';

import {
  FACES,
  MAX_SENTENCE,
  addTagCopy,
  appearanceSegments,
  avatarCopy,
  deleteAccountCopy,
  capTagInput,
  checkNewTag,
  editableTags,
  introducedCopy,
  introducedVM,
  mergeTagEdit,
  personCopy,
  personVM,
  profileCopy,
  profileFromNetwork,
  sentenceCard,
  sentenceCopy,
  sentenceCounter,
  suggestionList,
  type EditableTagVM,
  type IntroducedVM,
  type PersonVM,
} from './model';
import { bioFromSpeech, useBioTags } from './suggest';

export type { EditableTagVM, IntroducedVM, PersonVM, ProfileTagVM } from './model';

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

export type ProfilePopup = 'avatar' | 'sentence' | 'addTag' | 'deleteAccount' | null;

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
  error: string | null;
  /** Appearance (handoff F1, frame 2.5): under the tags, Light, Dark, System. A tap applies and stores at once. */
  appearance: {
    label: string;
    segments: readonly { key: ThemePreference; label: string }[];
    value: ThemePreference;
    select: (key: ThemePreference) => void;
  };
  /** mark: the brand glyph (google, apple) or icons.signInEmail (email) in the icon column (F4). */
  signInMethod: { label: string; caption: string; mark: SignInProvider };
  /** The row that opens the Blocked screen (F7). count null: no row. */
  blocked: { label: string; count: string | null; open: () => void };
  signOutLabel: string;
  signOut: () => void;
  signingOut: boolean;
  deleteAccountLabel: string;
  openDeleteAccount: () => void;
  popup: ProfilePopup;
  closePopup: () => void;
};

export function useMyProfileScreen(): MyProfileModel {
  const { profile, session } = useSession();
  const save = useSaveProfile();
  const blockedCount = useBlockedCount();
  const [popup, setPopup] = useState<ProfilePopup>(null);
  const [signingOut, setSigningOut] = useState(false);
  const tags = profile?.tags ?? [];
  const appearance = useThemePreference();
  const provider = signInProvider(session?.user);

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
      remove: () => save.mutate({ tags: tags.filter((x) => x !== t.tag), base: tags }),
    })),
    canAddTag: tags.length < MAX_TAGS,
    openAddTag: () => setPopup('addTag'),
    error: save.error ? errorText(save.error, 'profile') : null,
    appearance: {
      label: profileCopy.appearance,
      segments: appearanceSegments,
      value: appearance,
      select: setThemePreference,
    },
    signInMethod: { ...signInMethodLine(provider), mark: provider },
    blocked: { label: profileCopy.blockedLabel, count: blockedCount, open: () => nav.push(routes.blocked) },
    signOutLabel: profileCopy.signOut,
    signingOut,
    signOut: () => {
      if (signingOut) return;
      setSigningOut(true);
      // The gate sends a signed-out person to Sign in (frame 14 -> 01).
      void signOut().finally(() => setSigningOut(false));
    },
    deleteAccountLabel: profileCopy.deleteAccount,
    openDeleteAccount: () => setPopup('deleteAccount'),
    popup,
    closePopup: () => setPopup(null),
  };
}

export type DeleteAccountModel = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  confirm: () => void;
  pending: boolean;
  error: string | null;
};

/**
 * Delete account: delete_account() on the server, then sign out on this device (the same
 * path as Sign out: the session provider clears the query cache, the offline queue and every
 * local store, and the gate shows Sign in). Never queued: the mutation runs at once, so
 * offline it fails with "You're offline. Try again when you're back." and the popup stays.
 */
export function useDeleteAccount({ onClose }: { onClose: () => void }): DeleteAccountModel {
  const mutation = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: () => {
      haptics.warning();
      onClose();
      void signOut();
    },
  });
  return {
    title: deleteAccountCopy.title,
    body: deleteAccountCopy.body,
    confirmLabel: deleteAccountCopy.confirm,
    cancelLabel: deleteAccountCopy.cancel,
    pending: mutation.isPending,
    error: mutation.error ? errorText(mutation.error, 'account') : null,
    confirm: () => {
      if (!mutation.isPending) mutation.mutate();
    },
  };
}

export type AvatarPickerModel = {
  title: string;
  body: string;
  faces: readonly number[];
  value: number;
  select: (face: number) => void;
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
    faces: FACES,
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
    canSubmit: Boolean(tidy(value)) && !saving,
    saving,
    error: error ?? (full ? addTagCopy.tooMany : null),
    submit: () => {
      const check = checkNewTag(value, tags);
      if (check.error) return setError(check.error);
      if (check.tag) add(check.tag);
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

// ── A connection's profile ────────────────────────────────────────────────────────────────

function useContactProfile(id: string) {
  const { status } = useSession();
  const network = useNetworkQuery();
  // An id that is not a uuid cannot be a person: unavailable, and no request (it would be a 400).
  const validId = isRouteId(id);
  const fromNetwork = validId ? network.data?.find((c) => c.id === id) : undefined;
  const q = useQuery({
    queryKey: queryKeys.profile(id),
    queryFn: () => api.getProfile(id),
    enabled: status === 'ready' && validId,
    // Draw at once from the network list; the full profile (the sentence) follows.
    placeholderData: fromNetwork ? profileFromNetwork(fromNetwork) : undefined,
  });
  return { q, validId };
}

/**
 * not_allowed wins over cached data: after a block the refetch fails and the query keeps the
 * old profile, which must not be drawn. invalid_input (a malformed id) reads the same way.
 */
function contactStatus(q: { data?: ContactProfile; isError: boolean; error: unknown }, validId: boolean) {
  if (!validId) return 'unavailable' as const;
  if (q.isError && errorCode(q.error) === 'not_allowed') return 'unavailable' as const;
  if (q.data) return 'ready' as const;
  if (q.isError) return errorCode(q.error) === 'invalid_input' ? ('unavailable' as const) : ('error' as const);
  return 'loading' as const;
}

/** The line for 'unavailable' and 'error'. A malformed id reads like a person I may not see. */
function contactError(status: 'loading' | 'ready' | 'unavailable' | 'error', error: unknown): string | null {
  if (status === 'unavailable') return errorText(NOT_ALLOWED, 'person');
  if (status === 'error') return errorText(error, 'person');
  return null;
}
const NOT_ALLOWED = { code: 'not_allowed' } as const;

export type PersonPopup = 'menu' | 'ask' | 'report' | 'block' | 'remove' | null;

export type PersonModel = {
  status: 'loading' | 'ready' | 'unavailable' | 'error';
  error: string | null;
  /** Load the profile again ("Try again" after a failed load). */
  retry: () => void;
  backLabel: string;
  back: () => void;
  moreLabel: string;
  person: PersonVM | null;
  message: () => void;
  messagePending: boolean;
  messageError: string | null;
  openAsk: () => void;
  askTarget: AskTarget | null;
  popup: PersonPopup;
  openMenu: () => void;
  closePopup: () => void;
  menu: ReturnType<typeof profileMenuCopy> & { openRemove: () => void; openReport: () => void; openBlock: () => void };
  safetyPerson: SafetyPerson | null;
  /** After a block (Block confirm, or Done on "Report sent" with "Also block"). */
  onBlocked: () => void;
  /** After Remove from network (F20). */
  onRemoved: () => void;
};

export function usePerson(id: string): PersonModel {
  const { profile: me } = useSession();
  const { q, validId } = useContactProfile(id);
  const chat = useOpenDirectChat();
  const [popup, setPopup] = useState<PersonPopup>(null);
  const status = contactStatus(q, validId);
  // Only a 'ready' profile is drawn: data a failed refetch kept (after a block) is not.
  const data = status === 'ready' ? q.data : undefined;

  // An introduced contact has its own screen.
  useEffect(() => {
    if (data?.kind === 'introduced' && !q.isPlaceholderData) nav.replace(routes.intro(id));
  }, [data?.kind, q.isPlaceholderData, id]);

  const person = data && data.kind === 'met' ? personVM(data, me?.tags ?? []) : null;
  const name = data?.first_name ?? '';
  const leave = () => nav.back(routes.network);

  return {
    status,
    error: contactError(status, q.error),
    retry: () => {
      if (validId) void q.refetch();
    },
    backLabel: personCopy.back,
    back: () => nav.back(routes.network),
    moreLabel: personCopy.more,
    person,
    message: () => chat.open(id),
    messagePending: chat.pendingId === id,
    messageError: chat.error,
    openAsk: () => setPopup('ask'),
    // Only while they can introduce me (both rows, F20): else no Ask at all.
    askTarget:
      data && data.can_introduce
        ? { mutual: { id, firstName: data.first_name, face: data.avatar }, count: null, ask: '', tags: [] }
        : null,
    popup,
    openMenu: () => setPopup('menu'),
    closePopup: () => setPopup(null),
    menu: {
      ...profileMenuCopy(name),
      openRemove: () => setPopup('remove'),
      openReport: () => setPopup('report'),
      openBlock: () => setPopup('block'),
    },
    safetyPerson: data ? { id, firstName: data.first_name } : null,
    // F6, F20: the profile closes and the screen underneath shows (Network, All people, Inbox,
    // a chat); opened by link with nothing underneath, Network. The person is gone from it.
    onBlocked: leave,
    onRemoved: leave,
  };
}

export type IntroducedContactModel = {
  status: 'loading' | 'ready' | 'unavailable' | 'error';
  error: string | null;
  /** Load the profile again ("Try again" after a failed load). */
  retry: () => void;
  backLabel: string;
  back: () => void;
  contact: IntroducedVM | null;
  openChat: () => void;
};

export function useIntroducedContact(id: string): IntroducedContactModel {
  const { profile: me } = useSession();
  const { q, validId } = useContactProfile(id);
  const status = contactStatus(q, validId);
  // Only a 'ready' profile is drawn: data a failed refetch kept (after a block) is not.
  const data = status === 'ready' ? q.data : undefined;

  // Met in person since: the full Connection profile.
  useEffect(() => {
    if (data?.kind === 'met' && !q.isPlaceholderData) nav.replace(routes.person(id));
  }, [data?.kind, q.isPlaceholderData, id]);

  return {
    status,
    error: contactError(status, q.error),
    retry: () => {
      if (validId) void q.refetch();
    },
    backLabel: introducedCopy.back,
    back: () => nav.back(routes.network),
    contact:
      data && data.kind === 'introduced'
        ? introducedVM({ ...data, intro_conversation_id: q.isPlaceholderData ? null : data.intro_conversation_id }, me?.tags ?? [])
        : null,
    openChat: () => {
      if (data?.kind === 'introduced' && data.intro_conversation_id) nav.push(routes.chat(data.intro_conversation_id));
    },
  };
}
