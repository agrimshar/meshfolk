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
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { supabase } from '@/lib/backend';
import { env } from '@/lib/env';

import { authErrors, authErrorToFields, NO_ERRORS, providerStep, signInStep, signUpStep, type FieldErrors } from './model';
import { applePrefillStore } from './prefill';

/**
 * `confirmEmail`: the address must be confirmed first (Supabase email confirmation on). The
 * email screen then switches to sign in and shows emailCopy.confirmNotice.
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
 * not confirmed yet gives the confirm notice.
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
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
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

type AuthSettings = { mailer_autoconfirm?: unknown; external?: unknown };

let settings: Promise<AuthSettings | null> | null = null;

/**
 * Supabase Auth's public settings, read once. null when they cannot be read (asked again
 * next time).
 */
function authSettings(): Promise<AuthSettings | null> {
  settings ??= fetch(`${env.supabaseUrl}/auth/v1/settings`, { headers: { apikey: env.supabaseAnonKey } })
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
      const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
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
 * Sign out on this device. Scope 'local' removes the session before any request, so it
 * works offline. The session provider then clears the query cache, the offline queue and
 * every local draft.
 */
export async function signOut(): Promise<void> {
  await supabase.auth.signOut({ scope: 'local' });
}
