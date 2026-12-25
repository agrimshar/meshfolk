// The name step: with a first name, the monster and the yes to "18 or older" the profile exists,
// and the gate goes on by itself (app/(onboarding)/_layout.tsx).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { adultStore, useAdultMissing } from '@/features/auth/adult';
import { firstNameFrom, signInCopy } from '@/features/auth/model';
import { applePrefillStore } from '@/features/auth/prefill';
import { useSession } from '@/features/auth/session';
import { useClaimWaiting } from '@/features/auth/waitingClaim';
import { nameProblem } from '@/features/profile/model';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { useIsOnline } from '@/lib/online';
import { lookFromId, lookWords, nextLook } from '@/lib/look';
import { queryKeys } from '@/lib/queryKeys';
import { useStore } from '@/lib/store';

import { aboutStore, onboardingDraft } from './about';
import { leaveForAnotherAccount } from './anotherAccount';
import { MAX_FIRST_NAME, capFirstName, onboardingCopy } from './model';

/**
 * `face` and `nextFace()`; the field (`value`, `setValue`, `fieldError` in place of `hint`);
 * `adult`, the tick, only when Sign in did not have it; `next()`, which says what is missing
 * instead of doing nothing; `lead` and no `steps` when a scanned code waits, and `startInField`:
 * with one thing to type and someone standing there, the keyboard is up at once. `error` goes when
 * the name is changed or the phone is online again. `another()` leaves for the ways in, with the
 * scanned code and what was typed here (anotherAccount.ts).
 */
export function useNameStep() {
  const { session, userId } = useSession();
  const client = useQueryClient();
  const draft = useStore(onboardingDraft);
  const apple = useStore(applePrefillStore);
  const adult = useStore(adultStore);
  const askAdult = useAdultMissing();
  const claim = useClaimWaiting();
  const [pressed, setPressed] = useState(false);
  const copy = onboardingCopy.name;
  const value = draft.firstName ?? firstNameFrom(apple, session?.user);
  const face = draft.face ?? lookFromId(userId);

  const save = useMutation({
    mutationFn: () => api.updateProfile({ first_name: tidy(value), avatar: face, adult: true }),
    onSuccess: (profile) => {
      // Before the profile lands: the gate reads it to know where to go on.
      aboutStore.set(claim ? 'connection' : 'name');
      client.setQueryData(queryKeys.myProfile(userId), profile);
    },
  });

  const { reset } = save;
  const online = useIsOnline();
  useEffect(() => {
    if (online) reset();
  }, [online, reset]);

  return {
    title: copy.title,
    startInField: claim,
    lead: claim ? copy.next : null,
    steps: claim ? null : { step: 1, of: 3 },
    face,
    faceLabel: copy.changeFace,
    faceSpoken: copy.face(lookWords(face)),
    nextFace: () => onboardingDraft.set((d) => ({ ...d, face: nextLook(face) })),
    fieldLabel: copy.fieldLabel,
    value,
    setValue: (text: string) => {
      if (save.isError) reset();
      onboardingDraft.set((d) => ({ ...d, firstName: capFirstName(text) }));
    },
    maxLength: MAX_FIRST_NAME,
    hint: copy.hint,
    fieldError: pressed ? nameProblem(value) : null,
    adult: askAdult
      ? {
          label: signInCopy.adult,
          checked: adult,
          toggle: () => adultStore.set((on) => !on),
          error: pressed && !adult ? signInCopy.adultMissing : null,
        }
      : null,
    continueLabel: onboardingCopy.continue,
    /** False: the name is missing, or is none (nameProblem). */
    next: (): boolean => {
      setPressed(true);
      if (nameProblem(value)) return false;
      if (adultStore.get() && !save.isPending) save.mutate();
      return true;
    },
    saving: save.isPending,
    error: save.error ? errorText(save.error, 'profile') : null,
    anotherLabel: copy.another,
    another: () => void leaveForAnotherAccount(),
  };
}
