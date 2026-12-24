// Sign-in seam. The Sign in and email screens call these through the hooks in hooks.ts; the
// session provider (session.tsx) picks up the result through onAuthStateChange, and the
// gate in app/_layout.tsx moves the person on. Nothing here navigates.
//
// Which buttons show: signInMethods in src/lib/platform.ts (Apple on iPhone only, Apple
// and Google hidden in Expo Go, email everywhere).
//
// Apple and Google need configuration that this repo cannot hold (see the report and
// supabase/config.toml): the code paths below are complete and only wait for it.
//   Apple (iPhone, native ID token): an App ID with "Sign in with Apple" for the app's bundle
//   identifier; Supabase Apple provider enabled with that bundle id in its client ids.
//   Google (OAuth, web and native): a Google OAuth web client id and secret in the Supabase
//   Google provider; the site URL and meshfolk:// in the redirect allow list.
import { createClient } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { supabase } from '@/lib/backend';
import { env } from '@/lib/env';
import { limitedFetch } from '@/lib/supabase';

import {
  authErrors,
  authErrorToFields,
  isMailFailure,
  mailErrorToFields,
  NO_ERRORS,
  providerStep,
  signInStep,
  signUpStep,
  type FieldErrors,
} from './model';
import { applePrefillStore } from './prefill';

/**
 * `confirmEmail`: the address must be confirmed first (Supabase email confirmation on). The
 * email screen then asks for the code from the email.
 */
export type SignInResult = { ok: true } | { ok: false; errors: FieldErrors; confirmEmail?: true };

const ok: SignInResult = { ok: true };
const fail = (errors: FieldErrors): SignInResult => ({ ok: false, errors });
const confirmEmail: SignInResult = { ok: false, errors: NO_ERRORS, confirmEmail: true };
/** The person closed the Apple sheet or the browser: no error to show. */
const cancelled: SignInResult = { ok: false, errors: NO_ERRORS };

function networkFailure(): SignInResult {
  return fail({ ...NO_ERRORS, form: authErrors.offline });
}

async function passwordSignIn(email: string, password: string, afterSignUp: boolean): Promise<SignInResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  const confirmationOn = afterSignUp && error?.code === 'invalid_credentials' ? await emailConfirmationOn() : null;
  const step = signInStep({ error, afterSignUp, confirmationOn });
  if (step === 'signedIn') return ok;
  if (step === 'confirmEmail') return confirmEmail;
  return fail(authErrorToFields(error));
}

/**
 * Email and password. A wrong password and an unknown email give the same words; an address
 * not confirmed yet asks for the code from its email.
 */
export async function signInWithEmail(email: string, password: string): Promise<SignInResult> {
  try {
    return await passwordSignIn(email, password, false);
  } catch {
    return networkFailure();
  }
}

/**
 * New account by email, right with confirmation off (local: signs in at once) and on (a
 * hosted launch: the confirm notice). What Supabase answers in each case: signUpStep in
 * model.ts. If sign-up says the address has an account, try signing in with the same
 * password: the person gets in if it is theirs; otherwise they see what a new address would
 * show (the notice with confirmation on, "don't match" with it off), so the form never
 * confirms that an address has an account.
 */
export async function signUpWithEmail(email: string, password: string): Promise<SignInResult> {
  try {
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: webOrigin() } });
    if (isMailFailure(error)) return fail(mailErrorToFields(error, 'confirm'));
    switch (signUpStep({ error, user: Boolean(data.user), session: Boolean(data.session) })) {
      case 'signedIn':
        return ok;
      case 'confirmEmail':
        return confirmEmail;
      case 'trySignIn':
        return await passwordSignIn(email, password, true);
      case 'fail':
        return fail(error ? authErrorToFields(error) : { ...NO_ERRORS, form: authErrors.generic });
    }
  } catch {
    return networkFailure();
  }
}

/** Web: where a link in an email, or Google, comes back to. */
const webOrigin = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined);

/** Email the code that sets a new password. The answer is the same for an address with no account. */
export async function sendPasswordCode(email: string): Promise<SignInResult> {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: webOrigin() });
    return error ? fail(mailErrorToFields(error, 'reset')) : ok;
  } catch {
    return networkFailure();
  }
}

/** Email the code of a new account again. */
export async function sendConfirmCode(email: string): Promise<SignInResult> {
  try {
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: webOrigin() } });
    return error ? fail(mailErrorToFields(error, 'confirm')) : ok;
  } catch {
    return networkFailure();
  }
}

/** A new account's address is confirmed with the code from its email: signed in. */
export async function confirmWithCode(email: string, code: string): Promise<SignInResult> {
  try {
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    return error ? fail(authErrorToFields(error)) : ok;
  } catch {
    return networkFailure();
  }
}

/**
 * A client of its own for the forgotten password, in memory only. The code signs a person in, and
 * the app's own client would move on to Network before the new password is saved.
 */
const recovery = () =>
  createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { fetch: limitedFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'meshfolk-recovery' },
  });
/** The code was right but the password was not: a code works once, so the next try goes on from here. */
let opened: { key: string; client: ReturnType<typeof recovery> } | null = null;

/** The code from the email and a new password: saved, and signed in with it. */
export async function setNewPassword(email: string, code: string, password: string): Promise<SignInResult> {
  try {
    const key = `${email} ${code}`;
    if (opened?.key !== key) {
      const client = recovery();
      const { error } = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
      if (error) return fail(authErrorToFields(error));
      opened = { key, client };
    }
    const saved = await opened.client.auth.updateUser({ password });
    // The password they typed is the one they had: that is the way in as well.
    if (saved.error && saved.error.code !== 'same_password') return fail(authErrorToFields(saved.error));
    const { data } = await opened.client.auth.getSession();
    if (!data.session) return fail({ ...NO_ERRORS, form: authErrors.generic });
    const { error } = await supabase.auth.setSession(data.session);
    if (error) return fail(authErrorToFields(error));
    opened = null;
    return ok;
  } catch {
    return networkFailure();
  }
}

type AuthSettings = { mailer_autoconfirm?: unknown; external?: unknown };

let settings: Promise<AuthSettings | null> | null = null;

/**
 * Supabase Auth's public settings, read once. null when they cannot be read (asked again
 * next time).
 */
function authSettings(): Promise<AuthSettings | null> {
  settings ??= limitedFetch(`${env.supabaseUrl}/auth/v1/settings`, { headers: { apikey: env.supabaseAnonKey } })
    .then((r) => (r.ok ? (r.json() as Promise<AuthSettings>) : null))
    .catch(() => null)
    .then((read) => {
      if (read === null) settings = null;
      return read;
    });
  return settings;
}

/** Must a new address be confirmed? (mailer_autoconfirm false = confirmation on). */
async function emailConfirmationOn(): Promise<boolean | null> {
  const read = await authSettings();
  return typeof read?.mailer_autoconfirm === 'boolean' ? !read.mailer_autoconfirm : null;
}

/**
 * Stop before Apple's sheet or Google's page when the provider is switched off in Supabase
 * Auth or the settings cannot be read. Without this, Google with the provider off leaves the
 * person on Supabase's raw error page. null: go on.
 */
async function providerBlock(provider: 'apple' | 'google'): Promise<SignInResult | null> {
  const step = providerStep(await authSettings(), provider);
  if (step === 'off') return fail({ ...NO_ERRORS, form: authErrors.methodOff });
  if (step === 'unknown') return networkFailure();
  return null;
}

/**
 * Sign in with Apple, iPhone only, not in Expo Go. A random nonce: its SHA-256 goes to
 * Apple, the raw value to Supabase, which checks they match (supabase/config.toml keeps
 * skip_nonce_check off for Apple).
 */
export async function signInWithApple(): Promise<SignInResult> {
  try {
    const blocked = await providerBlock('apple');
    if (blocked) return blocked;
    const rawNonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) return fail({ ...NO_ERRORS, form: authErrors.generic });
    const givenName = credential.fullName?.givenName?.trim();
    if (givenName) applePrefillStore.set(givenName.slice(0, 40));
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    });
    return error ? fail(authErrorToFields(error)) : ok;
  } catch (error) {
    if ((error as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED') return cancelled;
    return fail({ ...NO_ERRORS, form: authErrors.generic });
  }
}

/**
 * Google through Supabase OAuth (PKCE).
 * - Web: the page goes to Google and comes back to this site with ?code=; supabase.ts has
 *   detectSessionInUrl on web, which finishes the sign in. Resolves before the page leaves.
 * - Native: the consent page opens in an auth session (expo-web-browser), which returns
 *   meshfolk://?code=...; the code is exchanged here. The redirect is the app root so that
 *   an Android deep link lands on `/`, which the gate already handles.
 */
export async function signInWithGoogle(): Promise<SignInResult> {
  try {
    const blocked = await providerBlock('google');
    if (blocked) return blocked;
    if (Platform.OS === 'web') {
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: webOrigin() } });
      return error ? fail(authErrorToFields(error)) : ok;
    }
    const redirectTo = Linking.createURL('/');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url) return fail(authErrorToFields(error));
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return cancelled;
    const { queryParams } = Linking.parse(result.url);
    const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
    if (!code) return fail({ ...NO_ERRORS, form: authErrors.generic });
    const exchange = await supabase.auth.exchangeCodeForSession(code);
    return exchange.error ? fail(authErrorToFields(exchange.error)) : ok;
  } catch {
    return networkFailure();
  }
}

/**
 * Sign out on this device. Scope 'local' removes the session before any request, so it works at
 * once and offline. The session provider then takes everything of the person off the device (forget.ts).
 */
export async function signOut(): Promise<void> {
  await supabase.auth.signOut({ scope: 'local' });
}

/** Sign out on every phone and browser, this one too. Needs the server: `error` when it did not answer. */
export async function signOutEverywhere(): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    return { error: error ? authErrorToFields(error).form : null };
  } catch {
    return { error: authErrors.offline };
  }
}

/** Each line under the field it is about, `form` above the button. */
export type PasswordChange = { ok: true } | { ok: false; current: string | null; next: string | null; form: string | null };

/**
 * A new password for an account that has one. The current password signs in once more, and this
 * phone goes on with that sign-in: the server takes a new password only soon after one
 * (secure_password_change). It then ends every other session, the earlier one of this phone too.
 */
export async function changePassword(current: string, next: string): Promise<PasswordChange> {
  const failed = (at: Partial<{ current: string | null; next: string | null; form: string | null }>): PasswordChange => ({
    ok: false,
    current: null,
    next: null,
    form: null,
    ...at,
  });
  try {
    const { data } = await supabase.auth.getSession();
    const email = data.session?.user.email;
    if (!email) return failed({ form: authErrors.generic });

    const again = await recovery().auth.signInWithPassword({ email, password: current });
    if (again.error || !again.data.session) {
      const fields = authErrorToFields(again.error);
      return failed(fields.password ? { current: authErrors.currentWrong } : { form: fields.form ?? authErrors.generic });
    }
    const moved = await supabase.auth.setSession(again.data.session);
    if (moved.error) return failed({ form: authErrorToFields(moved.error).form ?? authErrors.generic });

    const saved = await supabase.auth.updateUser({ password: next });
    if (!saved.error) return { ok: true };
    if (saved.error.code === 'same_password') return failed({ next: authErrors.passwordSame });
    const fields = authErrorToFields(saved.error);
    return failed({ next: fields.password, form: fields.password ? null : (fields.form ?? authErrors.generic) });
  } catch {
    return failed({ form: authErrors.offline });
  }
}
