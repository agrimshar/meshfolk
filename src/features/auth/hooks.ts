// Auth hooks: the ways to sign in, and the email form.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useSignInChoices()     Everything <SignInChoices> shows: { methods (which buttons), copy,
//                        adult and toggleAdult ("I'm 18 or older"), adultError (why nothing
//                        happened, beside the tick), pending ('apple' | 'google' | null),
//                        error (under the buttons), continueWithApple(), continueWithGoogle(),
//                        continueWithEmail(), legal (the links at the foot) }.
// useEmailSignIn()       The email screen: src/features/auth/useEmailSignIn.ts.
// Success needs no navigation: the gate moves on by itself.
// (The sign-in method line and sign out are in src/features/settings.)
// useMyProfile(userId)   Used by the session gate only.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';

import { nav, routes } from '@/lib/nav';
import { signInMethods } from '@/lib/platform';
import { useStore } from '@/lib/store';

import { adultStore } from './adult';
import { signInCopy } from './model';
import { signInWithApple, signInWithGoogle, type SignInResult } from './signIn';

export { useMyProfile } from './profileQuery';

type Provider = 'apple' | 'google';

/** The ways in, on Sign in and on the page of a scanned code. */
export function useSignInChoices() {
  const adult = useStore(adultStore);
  const [asked, setAsked] = useState(false);
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (which: Provider, signIn: () => Promise<SignInResult>) => {
    if (pending) return;
    if (!adultStore.get()) return setAsked(true);
    setPending(which);
    setError(null);
    void signIn().then((result) => {
      setPending(null);
      if (!result.ok) setError(result.errors.form ?? result.errors.password ?? result.errors.email);
    });
  };

  return {
    methods: signInMethods,
    copy: signInCopy,
    adult,
    toggleAdult: () => adultStore.set((on) => !on),
    adultError: asked && !adult ? signInCopy.adultMissing : null,
    pending,
    error,
    continueWithApple: () => run('apple', signInWithApple),
    continueWithGoogle: () => run('google', signInWithGoogle),
    /** Never stopped by the tick: the form asks for it when it makes an account. */
    continueWithEmail: () => nav.push(routes.email),
    legal: [
      { label: signInCopy.legal.terms, onPress: () => nav.push(routes.terms) },
      { label: signInCopy.legal.rules, onPress: () => nav.push(routes.rules) },
      { label: signInCopy.legal.privacy, onPress: () => nav.push(routes.privacy) },
    ],
  };
}
