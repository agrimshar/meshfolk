// The email screen: sign in, create an account, a new password, a new account's code. One form,
// four modes (EmailMode in model.ts). Success needs no navigation: the gate moves on by itself.
import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { useCodePage } from '@/features/meet/pendingConnect';
import { nav, routes } from '@/lib/nav';
import { isSignedInPath } from '@/lib/routes';
import { useStore } from '@/lib/store';

import { adultStore, useAdultMissing } from './adult';
import { codeDigits, liveStep, resendIn, type EmailStep } from './emailStep';
import { emailStepStore } from './emailStepStore';
import { someoneWasHere } from './forget';
import { meantDomain, withDomain } from './mailTypo';
import {
  authErrors,
  emailCopy,
  firstWrong,
  hasErrors,
  isMismatch,
  NO_ERRORS,
  openingMode,
  signInCopy,
  validateEmailForm,
  type EmailMode,
  type FieldErrors,
} from './model';
import { returnToStore } from './returnTo';
import { confirmWithCode, sendConfirmCode, sendPasswordCode, setNewPassword, signInWithEmail, signUpWithEmail, type SignInResult } from './signIn';
import { useClaimWaiting } from './waitingClaim';

/**
 * - `mode`, `title`, `lead` (under the title or null).
 * - The fields and their errors: `show` says which are on the form. Typing clears a field's error.
 *   `misses` counts the tries that failed, and `firstWrong` is the field to go to after one.
 * - `adult`: the tick, only when an account is made and Sign in did not have it already.
 * - `didYouMean`: "Did you mean gmail.com?" after the first press on "Create account" with such an
 *   address, else null. Its press puts the address right; the same press on "Create account" again
 *   goes on with the address as it was typed.
 * - `submit` (`submitLabel`, `pending`), `switchMode` (`switchLabel`; null: none), `forgot`,
 *   `resend` (null when there is nothing to send again), `back` (out of reset and confirm to the form).
 * - `mismatch`: email and password did not match. From then on the way to an account and "Forgot
 *   password?" stand under the password, and the first of them not at the foot as well.
 * - `errors.form` under the button; `notice` there when it is no error.
 */
export function useEmailSignIn() {
  const claim = useClaimWaiting();
  const codePage = useCodePage();
  const returnTo = useStore(returnToStore);
  // As it was when the form opened: signing in on it must not turn it round on the way out.
  const [wasHere] = useState(someoneWasHere);
  const step = liveStep(useStore(emailStepStore), useNow());
  const adult = useStore(adultStore);
  const askAdult = useAdultMissing();
  const [chosen, setChosen] = useState<EmailMode | null>(null);
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [misses, setMisses] = useState(0);
  /** The address that "Did you mean gmail.com?" was asked about. */
  const [askedAbout, setAskedAbout] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const [adultError, setAdultError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<'submit' | 'resend' | null>(null);

  // A code on its way comes first, also after the page was loaded again; then what the person chose.
  const opening = openingMode({ claim, someoneWasHere: wasHere, returning: returnTo !== null && isSignedInPath(returnTo) });
  const mode: EmailMode = step?.for ?? chosen ?? opening;
  const email = step?.email ?? typedEmail ?? '';
  const codeSent = step?.for === 'reset';

  const inner = mode === 'reset' || mode === 'confirm';
  const address = email.trim();
  const meant = mode === 'signUp' ? meantDomain(address) : null;

  const fail = (next: FieldErrors) => {
    setErrors(next);
    setMisses((n) => n + 1);
    if (isMismatch(next)) setMismatch(true);
  };

  const clear = (field: keyof FieldErrors) => setErrors((e) => ({ ...e, [field]: null, form: null }));
  const go = (next: EmailMode) => {
    setTypedEmail(email);
    emailStepStore.reset();
    setChosen(next);
    // Between signing in and an account, what was typed stays.
    if (inner || next === 'reset') setPassword('');
    setCode('');
    setErrors(NO_ERRORS);
    setNotice(null);
    setAdultError(false);
    setMismatch(false);
  };
  const run = (what: 'submit' | 'resend', call: Promise<SignInResult>, then?: () => void) => {
    setPending(what);
    setNotice(null);
    void call.then((result) => {
      setPending(null);
      if (result.ok) return then?.();
      if (result.confirmEmail) {
        setErrors(NO_ERRORS);
        emailStepStore.set({ for: 'confirm', email: address, sentAt: Date.now() });
        return;
      }
      fail(result.errors);
    });
  };
  const sent = (purpose: 'reset' | 'confirm') => () => {
    setErrors(NO_ERRORS);
    emailStepStore.set({ for: purpose, email: address, sentAt: Date.now() });
  };

  const submit = () => {
    if (pending) return;
    const checked = validateEmailForm(mode, { email, password, code }, step !== null);
    const minor = mode === 'signUp' && !adultStore.get();
    const ask = meant !== null && !checked.email && askedAbout !== address;
    if (ask) setAskedAbout(address);
    setAdultError(minor);
    if (hasErrors(checked) || minor || ask) return fail(checked);
    setErrors(checked);
    if (mode === 'signIn') return run('submit', signInWithEmail(address, password));
    if (mode === 'signUp') return run('submit', signUpWithEmail(address, password));
    if (mode === 'confirm') return run('submit', confirmWithCode(address, code), () => emailStepStore.reset());
    if (codeSent) return run('submit', setNewPassword(address, code, password), () => emailStepStore.reset());
    return run('submit', sendPasswordCode(address), sent('reset'));
  };

  const resend = () => {
    if (pending || !step) return;
    const wait = waitLeft(step);
    if (wait > 0) return setErrors({ ...NO_ERRORS, form: authErrors.resendIn(wait) });
    setCode('');
    run('resend', step.for === 'reset' ? sendPasswordCode(step.email) : sendConfirmCode(step.email), () => {
      sent(step.for)();
      setNotice(emailCopy.sentAgain);
    });
  };

  // Loaded again on this form there is nothing to go back to: a scanned code has its own page.
  const back = () => (inner ? go(mode === 'reset' ? 'signIn' : 'signUp') : nav.back(codePage ?? routes.signIn));
  // Android's own back button does what the arrow does.
  useEffect(() => {
    if (!inner) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  });

  return {
    mode,
    title: emailCopy.title[mode],
    lead:
      mode === 'confirm' ? emailCopy.confirmSent(email) : mode === 'reset' ? (codeSent ? emailCopy.resetSent(email) : emailCopy.resetLead) : null,
    show: { email: step === null, code: step !== null, password: mode === 'signIn' || mode === 'signUp' || codeSent },
    email,
    setEmail: (value: string) => {
      setTypedEmail(value);
      clear('email');
    },
    password: {
      value: password,
      set: (value: string) => {
        setPassword(value);
        clear('password');
      },
      label: codeSent ? emailCopy.newPasswordLabel : emailCopy.passwordLabel,
      hint: mode === 'signIn' ? undefined : emailCopy.passwordHint,
      isNew: mode !== 'signIn',
      shown,
      toggle: () => setShown((on) => !on),
      toggleLabel: shown ? emailCopy.hidePassword : emailCopy.showPassword,
    },
    code,
    setCode: (value: string) => {
      setCode(codeDigits(value));
      clear('code');
    },
    adult:
      mode === 'signUp' && askAdult
        ? {
            label: signInCopy.adult,
            checked: adult,
            toggle: () => adultStore.set((on) => !on),
            error: adultError && !adult ? signInCopy.adultMissing : null,
          }
        : null,
    didYouMean:
      meant !== null && askedAbout === address
        ? {
            label: emailCopy.didYouMean(meant),
            accept: () => {
              setTypedEmail(withDomain(address, meant));
              clear('email');
            },
          }
        : null,
    errors,
    misses,
    firstWrong: firstWrong(errors),
    notice,
    pending,
    submitLabel: codeSent ? emailCopy.submitReset : emailCopy.submit[mode],
    submit,
    switchLabel: mode === 'signIn' || mode === 'signUp' ? emailCopy.switchMode[mode] : null,
    switchMode: () => go(mode === 'signIn' ? 'signUp' : 'signIn'),
    mismatch,
    forgot: mode === 'signIn' || (mode === 'signUp' && mismatch) ? () => go('reset') : null,
    resend: step ? resend : null,
    back,
    copy: emailCopy,
  };
}

const waitLeft = (step: EmailStep) => resendIn(step, Date.now());

/** The time, read again when the code runs out. A minute is close enough for an hour. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
