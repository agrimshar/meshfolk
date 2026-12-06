import { describe, expect, it } from 'vitest';

import { authErrors, authErrorToFields, emailCopy, providerStep, signInPeekHeight, signInStep, signUpStep } from './model';

const exists = { code: 'user_already_exists', status: 422, message: 'User already registered' };
const wrongPassword = { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' };
const notConfirmed = { code: 'email_not_confirmed', status: 400, message: 'Email not confirmed' };

describe('sign up with email confirmation on (a hosted launch)', () => {
  it('a new address: a user and no session -> the confirm notice, no sign in attempt', () => {
    expect(signUpStep({ error: null, user: true, session: false })).toBe('confirmEmail');
  });

  it('an address with an account, Confirm phone on: an obfuscated user, no session -> the same notice', () => {
    expect(signUpStep({ error: null, user: true, session: false })).toBe('confirmEmail');
  });

  it('an address with an account, Confirm phone off: user_already_exists -> try it as a sign in', () => {
    expect(signUpStep({ error: exists, user: false, session: false })).toBe('trySignIn');
    // Not their password: the same notice a new address gets, never "don't match".
    expect(signInStep({ error: wrongPassword, afterSignUp: true, confirmationOn: true })).toBe('confirmEmail');
    // Their password but not confirmed yet: the notice, not the raw error.
    expect(signInStep({ error: notConfirmed, afterSignUp: true, confirmationOn: true })).toBe('confirmEmail');
    // Their password, confirmed: in.
    expect(signInStep({ error: null, afterSignUp: true, confirmationOn: true })).toBe('signedIn');
  });
});

describe('sign up with email confirmation off (local)', () => {
  it('a new address: a session -> signed in', () => {
    expect(signUpStep({ error: null, user: true, session: true })).toBe('signedIn');
  });

  it('an address with an account: try the password; a wrong one reads "don\'t match"', () => {
    expect(signUpStep({ error: { code: 'email_exists' }, user: false, session: false })).toBe('trySignIn');
    expect(signInStep({ error: wrongPassword, afterSignUp: true, confirmationOn: false })).toBe('fail');
    expect(authErrorToFields(wrongPassword).password).toBe(authErrors.mismatch);
    // The setting could not be read: the usual line.
    expect(signInStep({ error: wrongPassword, afterSignUp: true, confirmationOn: null })).toBe('fail');
  });

  it('other failures stay failures', () => {
    expect(signUpStep({ error: { code: 'weak_password' }, user: false, session: false })).toBe('fail');
    expect(signUpStep({ error: null, user: false, session: false })).toBe('fail');
  });
});

describe('sign in', () => {
  it('an address not confirmed yet shows the notice, not "Email not confirmed"', () => {
    expect(signInStep({ error: notConfirmed, afterSignUp: false, confirmationOn: null })).toBe('confirmEmail');
  });
  it('a wrong password on the sign in form is always "don\'t match"', () => {
    expect(signInStep({ error: wrongPassword, afterSignUp: false, confirmationOn: true })).toBe('fail');
  });
  it('has the notice words', () => {
    expect(emailCopy.confirmNotice).toBe('Check your email for a link to confirm your address. Then sign in here.');
  });
});

describe('Apple and Google: may the sign in start?', () => {
  const settings = { external: { apple: false, google: true, email: true }, mailer_autoconfirm: true };

  it('goes on when the provider is switched on', () => {
    expect(providerStep(settings, 'google')).toBe('go');
  });

  it('stops when the provider is switched off', () => {
    expect(providerStep(settings, 'apple')).toBe('off');
  });

  it('is unknown when the settings could not be read or do not name the provider', () => {
    expect(providerStep(null, 'google')).toBe('unknown');
    expect(providerStep({}, 'google')).toBe('unknown');
    expect(providerStep({ external: {} }, 'apple')).toBe('unknown');
    expect(providerStep({ external: { google: 'yes' } }, 'google')).toBe('unknown');
  });
});

describe('signInPeekHeight', () => {
  it.each([
    [932, 210],
    [844, 210],
    [760, 210],
    [759, 130],
    [667, 130],
    [568, 114],
    [480, 96],
    [300, 96],
  ])('a %ipx window: peek %ipx', (height, peek) => {
    expect(signInPeekHeight(height)).toBe(peek);
  });
});
