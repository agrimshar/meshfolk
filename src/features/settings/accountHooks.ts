// The account: a new first name or password, signing out everywhere, deleting it. None of these is ever queued:
// each needs the server now, and says so when it cannot reach it.
//
// useSignOut()                      { signOut(), pending }: this phone only; works offline.
// useSignOutEverywhere()            { confirm(), pending, error }
// useDeleteAccount({ onClose })     { confirm(), pending, error }
// useChangeName({ onClose })        The popup's form.
// useChangePassword({ onClose })    The popup's form.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useToast } from '@/components';
import { MIN_PASSWORD } from '@/features/auth/model';
import { useSession } from '@/features/auth/session';
import { changePassword, signOut, signOutEverywhere } from '@/features/auth/signIn';
import { capFirstName, MAX_FIRST_NAME, onboardingCopy } from '@/features/onboarding/model';
import { nameProblem } from '@/features/profile/model';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { queryKeys } from '@/lib/queryKeys';

import { nameChange, nameCopy, passwordCopy } from './model';

export function useSignOut(): { signOut: () => void; pending: boolean } {
  const out = useMutation({ mutationFn: signOut });
  return { signOut: () => (out.isPending ? undefined : out.mutate()), pending: out.isPending };
}

export type ConfirmModel = { confirm: () => void; pending: boolean; error: string | null };

export function useSignOutEverywhere(): ConfirmModel {
  const out = useMutation({ mutationFn: signOutEverywhere });
  return {
    confirm: () => (out.isPending ? undefined : out.mutate()),
    pending: out.isPending,
    error: out.data?.error ?? null,
  };
}

export function useDeleteAccount({ onClose }: { onClose: () => void }): ConfirmModel {
  const remove = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: () => {
      haptics.warning();
      onClose();
      // The gate then shows Sign in, and nothing of the account stays on this phone.
      void signOut();
    },
  });
  return {
    confirm: () => (remove.isPending ? undefined : remove.mutate()),
    pending: remove.isPending,
    error: remove.error ? errorText(remove.error, 'account') : null,
  };
}

export type ChangeNameModel = {
  value: string;
  setValue: (text: string) => void;
  maxLength: number;
  hint: string;
  /** Under the field, in place of the hint. */
  fieldError: string | null;
  /** Above the button. */
  error: string | null;
  save: () => void;
  saving: boolean;
};

/** The rule of the name step (src/features/onboarding/useNameStep.ts), for a name that is there already. */
export function useChangeName({ onClose }: { onClose: () => void }): ChangeNameModel {
  const { userId, profile } = useSession();
  const client = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(profile?.first_name ?? '');
  const [tried, setTried] = useState(false);
  const change = nameChange(profile?.first_name ?? '', value);
  // The name I have may be older than the rule.
  const problem = change === 'same' ? null : nameProblem(value);
  const save = useMutation({
    // In line with the edits on Your profile, which put the whole profile into the cache too.
    scope: { id: 'update-profile' },
    mutationFn: (first_name: string) => api.updateProfile({ first_name }),
    onSuccess: (next) => {
      client.setQueryData(queryKeys.myProfile(userId), next);
      // Chats hold my name: in the list, at the top of a group chat and in its lines about me.
      for (const queryKey of [queryKeys.chats, queryKeys.conversationAll, queryKeys.messagesAll]) {
        void client.invalidateQueries({ queryKey });
      }
      haptics.success();
      onClose();
      toast.show(nameCopy.done);
    },
  });
  return {
    value,
    setValue: (text) => {
      setValue(capFirstName(text));
      if (save.isError) save.reset();
    },
    maxLength: MAX_FIRST_NAME,
    hint: onboardingCopy.name.hint,
    fieldError: tried ? problem : null,
    error: save.error ? errorText(save.error, 'name') : null,
    save: () => {
      setTried(true);
      if (save.isPending || change === 'missing' || problem) return;
      if (change === 'same') onClose();
      else save.mutate(change.save);
    },
    saving: save.isPending,
  };
}

export type ChangePasswordModel = {
  current: string;
  setCurrent: (text: string) => void;
  next: string;
  setNext: (text: string) => void;
  /** Under the field that has to change. */
  currentError: string | null;
  nextError: string | null;
  /** Anything else, above the button. */
  error: string | null;
  save: () => void;
  saving: boolean;
};

export function useChangePassword({ onClose }: { onClose: () => void }): ChangePasswordModel {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: (result) => {
      if (!result.ok) return;
      haptics.success();
      onClose();
      toast.show(passwordCopy.done);
    },
  });
  const answer = save.data && !save.data.ok ? save.data : null;
  const missing = tried && !current ? passwordCopy.errors.currentMissing : null;
  const short = tried && next.length < MIN_PASSWORD ? passwordCopy.hint : null;
  return {
    current,
    // A changed field takes back what was said about it.
    setCurrent: (text) => {
      setCurrent(text);
      if (answer) save.reset();
    },
    next,
    setNext: (text) => {
      setNext(text);
      if (answer) save.reset();
    },
    currentError: missing ?? answer?.current ?? null,
    nextError: short ?? answer?.next ?? null,
    error: answer?.form ?? null,
    save: () => {
      setTried(true);
      if (save.isPending || !current || next.length < MIN_PASSWORD) return;
      save.mutate();
    },
    saving: save.isPending,
  };
}
