// Sign in: copy, error words and the pure decisions behind them. No React here. The code that an
// email brings has its own rules in emailStep.ts.
import type { User } from '@supabase/supabase-js';

/** Sign in, and the choices wherever they are shown (SignInChoices). */
export const signInCopy = {
  headline: "The people you've met, and who they know.",
  apple: 'Continue with Apple',
  google: 'Continue with Google',
  email: 'Continue with email',
  adult: "I'm 18 or older",
  /** Apple or Google pressed, or an account asked for, before the tick. */
  adultMissing: 'Tick this first. meshfolk is for people who are 18 or older.',
  /** The links at the foot (LegalLine): the titles of the pages they open. */
  legal: { terms: 'Terms', rules: 'Community rules', privacy: 'Privacy Policy' },
} as const;

/**
 * The email screen's four steps. signUp also signs in someone who has an account already. reset
 * is one form: the address, and once the code is on its way the code and a new password.
 * confirm: a new account whose address must be confirmed first.
 */
export type EmailMode = 'signIn' | 'signUp' | 'reset' | 'confirm';

export const emailCopy = {
  title: { signIn: 'Sign in with email', signUp: 'Create your account', reset: 'Set a new password', confirm: 'Check your email' },
  emailLabel: 'Email',
  passwordLabel: 'Password',
  newPasswordLabel: 'New password',
  codeLabel: 'Code from the email',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  passwordHint: 'At least 8 characters.',
  submit: { signIn: 'Sign in', signUp: 'Create account', reset: 'Email me a code', confirm: 'Continue' },
  submitReset: 'Save and sign in',
  switchMode: { signIn: 'New here? Create an account', signUp: 'Have an account? Sign in' },
  forgot: 'Forgot password?',
  /** A button under the address: pressing it puts the address right (mailTypo.ts). */
  didYouMean: (domain: string) => `Did you mean ${domain}?`,
  resend: 'Send a new code',
  back: 'Back',
  resetLead: "We'll email you a code.",
  /** Never says whether the address has an account. */
  resetSent: (email: string) => `If ${email} has an account, a code is on its way. It works for an hour.`,
  confirmSent: (email: string) => `We sent a code to ${email}. Type it here, or open the link in that email.`,
  /** After "Send a new code". */
  sentAgain: 'A new code is on its way.',
} as const;

/**
 * What the form opens on. A phone that nobody signed in on belongs to a new person, and "Create
 * your account" lets in who has an account as well; the other way round "Sign in" would only tell a
 * new person that their password is wrong. Signing in comes first for who was signed in here in this
 * run of the app, and for a link into the app (`returning`): that person has an account.
 * `claim`: a scanned code waits.
 */
export function openingMode(i: { claim: boolean; someoneWasHere: boolean; returning: boolean }): 'signIn' | 'signUp' {
  return i.claim || (!i.someoneWasHere && !i.returning) ? 'signUp' : 'signIn';
}

export const MIN_PASSWORD = 8;

/** The fewest digits a code has (6 on the local stack, 8 hosted). */
export const MIN_CODE = 6;

export type FieldErrors = { email: string | null; password: string | null; code: string | null; form: string | null };

export const NO_ERRORS: FieldErrors = { email: null, password: null, code: null, form: null };

export const authErrors = {
  emailMissing: 'Enter your email.',
  emailInvalid: 'Check your email address.',
  passwordMissing: 'Enter your password.',
  passwordShort: 'Use at least 8 characters.',
  passwordCommon: 'Choose a password that is harder to guess.',
  passwordSame: 'That is the password you have now.',
  currentWrong: "That isn't your current password. If you forgot it, sign out and choose Forgot password.",
  mismatch: "That email and password don't match.",
  codeMissing: 'Type the code from the email.',
  codeWrong: "That code doesn't work. Check it, or send a new one.",
  /** An email asked for sooner than the server sends one. */
  resendIn: (seconds: number) => `You can ask for a new code in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
  mailWait: "We can't send another email yet. Try again in a few minutes.",
  /** The server has no way to send email. Nothing was changed. */
  mailOff: {
    reset: "We can't send email right now, so a new password has to wait. Your old one still works.",
    confirm: "We can't send email right now, so we can't make an account with this address yet.",
  },
  tooMany: 'Too many tries. Wait a minute, then try again.',
  offline: "Can't reach meshfolk right now. Check your connection, then try again.",
  methodOff: "This way of signing in isn't available right now.",
  generic: 'Something went wrong. Try again.',
} as const;

/**
 * Check what the form shows before calling the server. NO_ERRORS when it may be sent.
 * `codeSent` (reset): the code and the new password are on the form too.
 */
export function validateEmailForm(
  mode: EmailMode,
  form: { email: string; password: string; code: string },
  codeSent = false,
): FieldErrors {
  const errors: FieldErrors = { ...NO_ERRORS };
  const email = form.email.trim();
  if (!email) errors.email = authErrors.emailMissing;
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = authErrors.emailInvalid;
  if (codeSent && form.code.length < MIN_CODE) errors.code = form.code ? authErrors.codeWrong : authErrors.codeMissing;
  const setsPassword = mode === 'signUp' || (mode === 'reset' && codeSent);
  if (setsPassword || mode === 'signIn') {
    if (!form.password) errors.password = authErrors.passwordMissing;
    else if (setsPassword && form.password.length < MIN_PASSWORD) errors.password = authErrors.passwordShort;
  }
  return errors;
}

export function hasErrors(errors: FieldErrors): boolean {
  return Boolean(errors.email || errors.password || errors.code || errors.form);
}

type AuthErrorLike =
  | { code?: string; status?: number; name?: string; message?: string; reasons?: readonly string[] }
  | null
  | undefined;

/**
 * The server could not send the email: it has no sender yet (Supabase's own sends to the
 * project's members only), or the sender refused.
 */
export function isMailFailure(error: AuthErrorLike): boolean {
  if (!error) return false;
  return error.code === 'email_address_not_authorized' || /error sending .*(email|mail)/i.test(error.message ?? '');
}

/** An email was asked for and did not go: the words for it, by what it was for. */
export function mailErrorToFields(error: AuthErrorLike, purpose: 'reset' | 'confirm'): FieldErrors {
  if (isMailFailure(error)) return { ...NO_ERRORS, form: authErrors.mailOff[purpose] };
  if (error?.code === 'over_email_send_rate_limit') return { ...NO_ERRORS, form: authErrors.mailWait };
  return authErrorToFields(error);
}

/**
 * Supabase Auth error -> the field it belongs to and plain words. Never says whether an
 * email has an account: a wrong password and an unknown email read the same.
 */
export function authErrorToFields(error: AuthErrorLike): FieldErrors {
  if (!error) return { ...NO_ERRORS };
  const code = error.code ?? '';
  if (code === 'invalid_credentials' || code === 'user_not_found') {
    return { ...NO_ERRORS, password: authErrors.mismatch };
  }
  if (code === 'email_address_invalid' || code === 'validation_failed') {
    return { ...NO_ERRORS, email: authErrors.emailInvalid };
  }
  if (code === 'otp_expired') return { ...NO_ERRORS, code: authErrors.codeWrong };
  if (code === 'weak_password') {
    const short = !error.reasons?.length || error.reasons.includes('length');
    return { ...NO_ERRORS, password: short ? authErrors.passwordShort : authErrors.passwordCommon };
  }
  if (code.startsWith('over_') || error.status === 429) return { ...NO_ERRORS, form: authErrors.tooMany };
  if (code === 'signup_disabled' || code === 'email_provider_disabled' || code === 'provider_disabled') {
    return { ...NO_ERRORS, form: authErrors.methodOff };
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || /fetch|network/i.test(error.message ?? '')) {
    return { ...NO_ERRORS, form: authErrors.offline };
  }
  return { ...NO_ERRORS, form: authErrors.generic };
}

/** "That email and password don't match.": the two ways out stand right under it. */
export function isMismatch(errors: FieldErrors): boolean {
  return errors.password === authErrors.mismatch;
}

/** The field to go to after a try that failed: the first with an error, from the top. */
export function firstWrong(errors: FieldErrors): 'email' | 'code' | 'password' | null {
  return errors.email ? 'email' : errors.code ? 'code' : errors.password ? 'password' : null;
}

/** signUp() with an email that already has an account: the caller tries signing in instead. */
export function isExistingAccount(error: AuthErrorLike): boolean {
  return error?.code === 'user_already_exists' || error?.code === 'email_exists';
}

/**
 * What a signUp() answer means. How Supabase Auth answers:
 * - Confirmation off (local): a new address gets a user and a session; an address with an
 *   account gets user_already_exists.
 * - Confirmation on: a new address gets a user and no session (a link goes to the address).
 *   An address with an account gets the same shape (an obfuscated user, no session) when
 *   Confirm phone is on too; with Confirm phone off it gets user_already_exists instead.
 * So a user with no session is "confirm your address", whatever the address, and
 * user_already_exists is tried as a sign in with the same password (signInStep).
 */
export function signUpStep(answer: {
  error: AuthErrorLike;
  user: boolean;
  session: boolean;
}): 'signedIn' | 'confirmEmail' | 'trySignIn' | 'fail' {
  if (isExistingAccount(answer.error)) return 'trySignIn';
  if (answer.error) return 'fail';
  if (answer.session) return 'signedIn';
  return answer.user ? 'confirmEmail' : 'fail';
}

/**
 * What a signInWithPassword() answer means. An address not confirmed yet (the right
 * password) reads as the confirm notice, never the raw "Email not confirmed". After sign-up
 * said the address has an account, a wrong password also reads as the notice when
 * confirmation is on: a new address shows the notice, so an existing one must too, or the
 * form would tell that the address has an account. Confirmation off or unknown: the usual
 * "don't match" line (authErrorToFields).
 */
export function signInStep(input: {
  error: AuthErrorLike;
  afterSignUp: boolean;
  confirmationOn: boolean | null;
}): 'signedIn' | 'confirmEmail' | 'fail' {
  const code = input.error?.code;
  if (!input.error) return 'signedIn';
  if (code === 'email_not_confirmed') return 'confirmEmail';
  if (input.afterSignUp && input.confirmationOn === true && code === 'invalid_credentials') return 'confirmEmail';
  return 'fail';
}

/**
 * May Apple or Google sign in start? Read from Supabase Auth's public settings
 * (`external.<provider>`). 'off': the provider is not switched on, so the person sees
 * authErrors.methodOff instead of Supabase's raw error page. 'unknown': the settings could
 * not be read (no connection).
 */
export function providerStep(settings: unknown, provider: 'apple' | 'google'): 'go' | 'off' | 'unknown' {
  const external = (settings as { external?: unknown } | null | undefined)?.external;
  const on = (external as Record<string, unknown> | null | undefined)?.[provider];
  if (typeof on !== 'boolean') return 'unknown';
  return on ? 'go' : 'off';
}

export type SignInProvider = 'apple' | 'google' | 'email';

/** Which method this session used (app_metadata.provider). */
export function signInProvider(user: Pick<User, 'app_metadata'> | null | undefined): SignInProvider {
  const provider = user?.app_metadata?.provider;
  return provider === 'apple' || provider === 'google' ? provider : 'email';
}

/** Your profile (Tags.html): "Signed in with Apple" / "Use the same method on every device". */
export function signInMethodLine(provider: SignInProvider): { label: string; caption: string } {
  const name = provider === 'apple' ? 'Apple' : provider === 'google' ? 'Google' : 'email';
  return { label: `Signed in with ${name}`, caption: 'Use the same method on every device' };
}

/**
 * A first name to prefill onboarding with, from what Apple or Google gave. Apple gives a
 * name only on the very first authorization (kept on the device, see prefill.ts); Google
 * puts it in user_metadata. At most 40 characters, first word only.
 */
export function firstNameFrom(
  storedApple: string | null | undefined,
  user: Pick<User, 'user_metadata'> | null | undefined,
): string {
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const pick = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const candidates = [
    pick(storedApple),
    pick(meta.given_name),
    pick(meta.first_name),
    pick(meta.full_name).split(/\s+/)[0] ?? '',
    pick(meta.name).split(/\s+/)[0] ?? '',
  ];
  const found = candidates.find((c) => c.length > 0) ?? '';
  return found.slice(0, 40);
}

/** The words that are not the picture: the logo, the headline, the choices, their gaps. */
const AROUND_PICTURE = 500;
const PICTURE_MIN = 92;
/** Taller, the two monsters would not both fit a 390px phone. */
const PICTURE_MAX = 264;
/** Below this window height the logo and the gaps get smaller (iPhone SE is 667). */
export const SHORT_SCREEN = 760;

/** How tall the drawing on Sign in is: what the window leaves it, within bounds. */
export function signInPictureHeight(windowHeight: number): number {
  return Math.min(PICTURE_MAX, Math.max(PICTURE_MIN, Math.round(windowHeight - AROUND_PICTURE)));
}
