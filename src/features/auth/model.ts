// Sign in: copy, error words and the pure decisions behind them. No React here.
//
// The Sign in screen (01) is drawn; the email screen is not ("build it from the Field and
// Button components", handoff). Its words are decided here, in the same voice, and flagged
// in the report.
import type { User } from '@supabase/supabase-js';

/** Sign in screen (Main.html), word for word. */
export const signInCopy = {
  headline: 'Meet people in person.',
  sub: 'Reach everyone they know, with a vouch.',
  apple: 'Continue with Apple',
  google: 'Continue with Google',
  email: 'Continue with email',
  legal: { before: 'By continuing you agree to our ', terms: 'Terms', and: ' and ', privacy: 'Privacy Policy', after: '.' },
} as const;

export type EmailMode = 'signIn' | 'signUp';

/** The email screen (not drawn: decided here). */
export const emailCopy = {
  title: { signIn: 'Sign in with email', signUp: 'Create your account' },
  emailLabel: 'Email',
  emailPlaceholder: 'Email',
  passwordLabel: 'Password',
  passwordPlaceholder: 'Password',
  passwordHint: { signIn: null, signUp: 'At least 8 characters.' },
  submit: { signIn: 'Sign in', signUp: 'Create account' },
  switchMode: { signIn: 'New here? Create an account', signUp: 'Have an account? Sign in' },
  back: 'Back',
  /** Under the button, not an error: the address must be confirmed before signing in. */
  confirmNotice: 'Check your email for a link to confirm your address. Then sign in here.',
} as const;

export const MIN_PASSWORD = 8;

export type FieldErrors = { email: string | null; password: string | null; form: string | null };

export const NO_ERRORS: FieldErrors = { email: null, password: null, form: null };

export const authErrors = {
  emailMissing: 'Enter your email.',
  emailInvalid: 'Check your email address.',
  passwordMissing: 'Enter your password.',
  passwordShort: 'Use at least 8 characters.',
  mismatch: "That email and password don't match.",
  tooMany: 'Too many tries. Wait a minute, then try again.',
  offline: "Can't reach meshfolk right now. Check your connection, then try again.",
  methodOff: "This way of signing in isn't available right now.",
  generic: 'Something went wrong. Try again.',
} as const;

/** Check the form before calling the server. Returns NO_ERRORS when it may be sent. */
export function validateEmailForm(mode: EmailMode, email: string, password: string): FieldErrors {
  const trimmed = email.trim();
  const errors: FieldErrors = { ...NO_ERRORS };
  if (!trimmed) errors.email = authErrors.emailMissing;
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) errors.email = authErrors.emailInvalid;
  if (!password) errors.password = authErrors.passwordMissing;
  else if (mode === 'signUp' && password.length < MIN_PASSWORD) errors.password = authErrors.passwordShort;
  return errors;
}

export function hasErrors(errors: FieldErrors): boolean {
  return Boolean(errors.email || errors.password || errors.form);
}

type AuthErrorLike = { code?: string; status?: number; name?: string; message?: string } | null | undefined;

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
  if (code === 'weak_password') return { ...NO_ERRORS, password: authErrors.passwordShort };
  if (code.startsWith('over_') || error.status === 429) return { ...NO_ERRORS, form: authErrors.tooMany };
  if (code === 'signup_disabled' || code === 'email_provider_disabled' || code === 'provider_disabled') {
    return { ...NO_ERRORS, form: authErrors.methodOff };
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || /fetch|network/i.test(error.message ?? '')) {
    return { ...NO_ERRORS, form: authErrors.offline };
  }
  return { ...NO_ERRORS, form: authErrors.generic };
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

/** Sign in (Main.html): the peek monster is 210 tall on a 230 stage in the 844 frame. */
const PEEK_FRAME = 210;
/** Below this window height the logo, the stage and the gaps get smaller (iPhone SE is 667). */
export const SHORT_SCREEN = 760;
/** On a short screen the peek is a fifth of the window height, within these bounds. */
const PEEK_SHARE = 0.2;
const PEEK_MIN = 96;
const PEEK_MAX = 130;
/** The stage is this much taller than the monster (230 for 210, as drawn). */
export const PEEK_STAGE_EXTRA = 20;

/** The peek monster's height on Sign in for a window this tall. */
export function signInPeekHeight(windowHeight: number): number {
  if (windowHeight >= SHORT_SCREEN) return PEEK_FRAME;
  return Math.min(PEEK_MAX, Math.max(PEEK_MIN, Math.round(windowHeight * PEEK_SHARE)));
}
