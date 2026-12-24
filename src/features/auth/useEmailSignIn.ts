// The email screen: sign in, create an account, a new password, a new account's code. One form,
// four modes (EmailMode in model.ts). Success needs no navigation: the gate moves on by itself.
import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

import { nav, routes } from '@/lib/nav';
import { useStore } from '@/lib/store';

import { adultStore, useAdultMissing } from './adult';
import { codeDigits, liveStep, resendIn } from './emailStep';
import { emailStepStore } from './emailStepStore';
import { authErrors, emailCopy, hasErrors, NO_ERRORS, signInCopy, validateEmailForm, type EmailMode, type FieldErrors } from './model';
import { confirmWithCode, sendConfirmCode, sendPasswordCode, setNewPassword, signInWithEmail, signUpWithEmail, type SignInResult } from './signIn';
import { useClaimWaiting } from './waitingClaim';

/**
 * - `mode`, `title`, `lead` (under the title or null).
 * - The fields and their errors: `show` says which are on the form. Typing clears a field's error.
 * - `adult`: the tick, only when an account is made and Sign in did not have it already.
 * - `submit` (`submitLabel`, `pending`), `switchMode` (`switchLabel` or null), `forgot`, `resend`
 *   (null when there is nothing to send again), `back` (out of reset and confirm to the form).
 * - `errors.form` under the button; `notice` there when it is no error.
 */
export function useEmailSignIn() {
  const claim = useClaimWaiting();
  const step = liveStep(useStore(emailStepStore), useNow());
  const adult = useStore(adultStore);
  const askAdult = useAdultMissing();
  const [chosen, setChosen] = useState<EmailMode | null>(null);
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [adultError, setAdultError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<'submit' | 'resend' | null>(null);

  // A code on its way comes first, also after the page was loaded again; then what the person
  // chose; then a new account for someone who just scanned a code.
  const mode: EmailMode = step?.for ?? chosen ?? (claim ? 'signUp' : 'signIn');
  const email = step?.email ?? typedEmail ?? '';
  const codeSent = step?.for === 'reset';

  const inner = mode === 'reset' || mode === 'confirm';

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
  };
  const run = (what: 'submit' | 'resend', call: Promise<SignInResult>, then?: () => void) => {
    setPending(what);
    setNotice(null);
    void call.then((result) => {
      setPending(null);
      if (result.ok) return then?.();
      if (result.confirmEmail) {
        setErrors(NO_ERRORS);
        emailStepStore.set({ for: 'confirm', email: email.trim(), sentAt: Date.now() });
        return;
      }
      setErrors(result.errors);
    });
  };
  const sent = (purpose: 'reset' | 'confirm') => () => {
    setErrors(NO_ERRORS);
    emailStepStore.set({ for: purpose, email: email.trim(), sentAt: Date.now() });
  };

  const submit = () => {
    if (pending) return;
    const checked = validateEmailForm(mode, { email, password, code }, step !== null);
    const minor = mode === 'signUp' && !adultStore.get();
    setErrors(checked);
    setAdultError(minor);
    if (hasErrors(checked) || minor) return;
    const address = email.trim();
    if (mode === 'signIn') return run('submit', signInWithEmail(address, password));
    if (mode === 'signUp') return run('submit', signUpWithEmail(address, password));
    if (mode === 'confirm') return run('submit', confirmWithCode(address, code), () => emailStepStore.reset());
    if (codeSent) return run('submit', setNewPassword(address, code, password), () => emailStepStore.reset());
    return run('submit', sendPasswordCode(address), sent('reset'));
  };

  const resend = () => {
    if (pending || !step) return;
    const wait = resendIn(step, Date.now());
    if (wait > 0) return setErrors({ ...NO_ERRORS, form: authErrors.resendIn(wait) });
    setCode('');
    run('resend', step.for === 'reset' ? sendPasswordCode(step.email) : sendConfirmCode(step.email), () => {
      sent(step.for)();
      setNotice(emailCopy.sentAgain);
    });
  };

  const back = () => (inner ? go(mode === 'reset' ? 'signIn' : 'signUp') : nav.back(routes.signIn));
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
    errors,
    notice,
    pending,
    submitLabel: codeSent ? emailCopy.submitReset : emailCopy.submit[mode],
    submit,
    switchLabel: mode === 'signIn' || mode === 'signUp' ? emailCopy.switchMode[mode] : null,
    switchMode: () => go(mode === 'signIn' ? 'signUp' : 'signIn'),
    forgot: mode === 'signIn' ? () => go('reset') : null,
    resend: step ? resend : null,
    back,
    copy: emailCopy,
  };
}

/** The time, read again when the code runs out. A minute is close enough for an hour. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
