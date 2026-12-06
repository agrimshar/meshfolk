// Auth hooks: sign in, the email form, the sign-in method line, sign out.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useSignInScreen()      Sign in (01, 51). { methods: which buttons to show, copy (headline,
//                        sub, button labels, legal line), pending ('apple' | 'google' |
//                        null: spinner on that button), error (one line under the buttons
//                        or null), continueWithApple(), continueWithGoogle(),
//                        continueWithEmail() (opens the email screen), openTerms(),
//                        openPrivacy() (the legal line's links: push the Terms and
//                        Privacy Policy pages, src/features/legal) }.
// useEmailSignIn()       The email screen (not drawn). { mode ('signIn' | 'signUp'), title,
//                        email, setEmail, password, setPassword, errors { email, password,
//                        form } (hint-line errors under each Field, form error under the
//                        button), passwordHint, submitLabel, switchLabel, pending, notice
//                        (not an error: "Check your email for a link to confirm your
//                        address. Then sign in here." as a caption in onSurfaceVariant
//                        where the form error goes; never with errors.form), submit(),
//                        switchMode(), back(), copy (field labels and placeholders) }.
//                        Success needs no navigation: the gate moves on by itself. When
//                        the address must be confirmed (email confirmation on), the
//                        screen switches to sign in, keeps the email, clears the password
//                        and shows the notice.
// (The sign-in method line and sign out on Your profile come from useMyProfileScreen() in
// src/features/profile/hooks.ts.)
// useMyProfile(userId)   Used by the session gate only.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';

import { nav, routes } from '@/lib/nav';
import { signInMethods } from '@/lib/platform';

import {
  emailCopy,
  hasErrors,
  NO_ERRORS,
  signInCopy,
  validateEmailForm,
  type EmailMode,
  type FieldErrors,
} from './model';
import {
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  type SignInResult,
} from './signIn';

export { useMyProfile } from './profileQuery';

export type SignInScreenModel = {
  methods: { apple: boolean; google: boolean; email: boolean };
  copy: typeof signInCopy;
  pending: 'apple' | 'google' | null;
  error: string | null;
  continueWithApple: () => void;
  continueWithGoogle: () => void;
  continueWithEmail: () => void;
  /** "Terms" in the legal line: the Terms page, inside the app on every platform. */
  openTerms: () => void;
  /** "Privacy Policy" in the legal line: the Privacy Policy page. */
  openPrivacy: () => void;
};

/** Sign in (01). */
export function useSignInScreen(): SignInScreenModel {
  const [pending, setPending] = useState<'apple' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (which: 'apple' | 'google', fn: () => Promise<SignInResult>) => {
    if (pending) return;
    setPending(which);
    setError(null);
    void fn().then((result) => {
      setPending(null);
      if (!result.ok) setError(result.errors.form ?? result.errors.password ?? result.errors.email);
    });
  };

  return {
    methods: { ...signInMethods },
    copy: signInCopy,
    pending,
    error,
    continueWithApple: () => run('apple', signInWithApple),
    continueWithGoogle: () => run('google', signInWithGoogle),
    continueWithEmail: () => nav.push(routes.email),
    openTerms: () => nav.push(routes.terms),
    openPrivacy: () => nav.push(routes.privacy),
  };
}

export type EmailSignInModel = {
  mode: EmailMode;
  title: string;
  email: string;
  setEmail: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  errors: FieldErrors;
  passwordHint: string | null;
  submitLabel: string;
  switchLabel: string;
  pending: boolean;
  /**
   * Not an error: "Check your email for a link to confirm your address. Then sign in here."
   * A caption in onSurfaceVariant where the form error goes. Never set together with
   * errors.form.
   */
  notice: string | null;
  submit: () => void;
  switchMode: () => void;
  back: () => void;
  copy: typeof emailCopy;
};

/** The email screen: sign in, or create an account. */
export function useEmailSignIn(initialMode: EmailMode = 'signIn'): EmailSignInModel {
  const [mode, setMode] = useState<EmailMode>(initialMode);
  const [email, setEmailState] = useState('');
  const [password, setPasswordState] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return {
    mode,
    title: emailCopy.title[mode],
    email,
    // Typing clears that field's error (no red borders; the hint line goes back to normal).
    setEmail: (value) => {
      setEmailState(value);
      setErrors((e) => ({ ...e, email: null, form: null }));
    },
    password,
    setPassword: (value) => {
      setPasswordState(value);
      setErrors((e) => ({ ...e, password: null, form: null }));
    },
    errors,
    passwordHint: emailCopy.passwordHint[mode],
    submitLabel: emailCopy.submit[mode],
    switchLabel: emailCopy.switchMode[mode],
    pending,
    notice,
    submit: () => {
      if (pending) return;
      const checked = validateEmailForm(mode, email, password);
      setErrors(checked);
      setNotice(null);
      if (hasErrors(checked)) return;
      setPending(true);
      const call = mode === 'signIn' ? signInWithEmail : signUpWithEmail;
      void call(email, password).then((result) => {
        setPending(false);
        if (result.ok) return;
        if (result.confirmEmail) {
          // The address must be confirmed first: sign in mode, the email kept, the
          // password cleared, the notice under the button.
          setMode('signIn');
          setPasswordState('');
          setErrors(NO_ERRORS);
          setNotice(emailCopy.confirmNotice);
          return;
        }
        setErrors(result.errors);
      });
    },
    switchMode: () => {
      setMode((m) => (m === 'signIn' ? 'signUp' : 'signIn'));
      setErrors(NO_ERRORS);
      setNotice(null);
    },
    back: () => nav.back(routes.signIn),
    copy: emailCopy,
  };
}

