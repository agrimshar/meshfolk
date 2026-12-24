import { describe, expect, it } from 'vitest';

import { codeDigits, liveStep, resendIn, type EmailStep } from './emailStep';
import {
  authErrors,
  authErrorToFields,
  firstWrong,
  isMismatch,
  mailErrorToFields,
  NO_ERRORS,
  openingMode,
  providerStep,
  signInPictureHeight,
  signInStep,
  signUpStep,
  validateEmailForm,
} from './model';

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

describe('what the email form opens on', () => {
  const fresh = { claim: false, someoneWasHere: false, returning: false };
  it('a new account, on a phone that nobody signed in on and wherever a scanned code waits', () => {
    expect(openingMode(fresh)).toBe('signUp');
    expect(openingMode({ ...fresh, claim: true, someoneWasHere: true, returning: true })).toBe('signUp');
  });
  it('signing in, after a sign-out and for a link into the app', () => {
    expect(openingMode({ ...fresh, someoneWasHere: true })).toBe('signIn');
    expect(openingMode({ ...fresh, returning: true })).toBe('signIn');
  });
});

describe('after a try that failed', () => {
  it('a wrong password and an unknown address both offer an account, and the password field comes next', () => {
    const errors = authErrorToFields(wrongPassword);
    expect(isMismatch(errors)).toBe(true);
    expect(firstWrong(errors)).toBe('password');
    expect(isMismatch(validateEmailForm('signIn', { email: 'a@b.co', password: '', code: '' }))).toBe(false);
  });
  it('the first field with an error, from the top; none for what no field can help', () => {
    expect(firstWrong(validateEmailForm('signUp', { email: '', password: '', code: '' }))).toBe('email');
    expect(firstWrong({ ...NO_ERRORS, code: authErrors.codeWrong, password: authErrors.passwordShort })).toBe('code');
    expect(firstWrong({ ...NO_ERRORS, form: authErrors.offline })).toBeNull();
  });
});

describe('what the form checks before it asks the server', () => {
  const form = { email: ' ada@example.com ', password: 'long enough', code: '123456' };

  it('signing in takes any password, a new account at least 8 characters', () => {
    expect(validateEmailForm('signIn', { ...form, password: 'old' })).toEqual(NO_ERRORS);
    expect(validateEmailForm('signUp', { ...form, password: 'short' }).password).toBe(authErrors.passwordShort);
    expect(validateEmailForm('signUp', form)).toEqual(NO_ERRORS);
  });

  it('a new password needs only the address first, then the code and the password', () => {
    expect(validateEmailForm('reset', { email: 'ada@example.com', password: '', code: '' })).toEqual(NO_ERRORS);
    const second = validateEmailForm('reset', { email: 'ada@example.com', password: '', code: '' }, true);
    expect([second.code, second.password]).toEqual([authErrors.codeMissing, authErrors.passwordMissing]);
    expect(validateEmailForm('reset', { ...form, code: '12' }, true).code).toBe(authErrors.codeWrong);
    expect(validateEmailForm('reset', form, true)).toEqual(NO_ERRORS);
  });

  it('confirming an address needs the code and no password', () => {
    expect(validateEmailForm('confirm', { ...form, password: '' }, true)).toEqual(NO_ERRORS);
  });

  it('an address that is missing or no address', () => {
    expect(validateEmailForm('signIn', { ...form, email: '  ' }).email).toBe(authErrors.emailMissing);
    expect(validateEmailForm('signIn', { ...form, email: 'ada@' }).email).toBe(authErrors.emailInvalid);
  });
});

describe('an email that does not go', () => {
  const noSender = { status: 500, message: 'Error sending recovery email' };
  const strangers = { code: 'email_address_not_authorized', status: 400 };

  it('no sender: says so, and that nothing changed', () => {
    for (const error of [noSender, strangers]) {
      expect(mailErrorToFields(error, 'reset').form).toBe(authErrors.mailOff.reset);
      expect(mailErrorToFields(error, 'confirm').form).toBe(authErrors.mailOff.confirm);
    }
  });
  it('too soon: wait; anything else keeps its own words', () => {
    expect(mailErrorToFields({ code: 'over_email_send_rate_limit', status: 429 }, 'reset').form).toBe(authErrors.mailWait);
    expect(mailErrorToFields({ name: 'AuthRetryableFetchError' }, 'reset').form).toBe(authErrors.offline);
  });
});

describe('a code that does not work, a password that is too easy', () => {
  it('belong to their own fields', () => {
    expect(authErrorToFields({ code: 'otp_expired', status: 403 }).code).toBe(authErrors.codeWrong);
    expect(authErrorToFields({ code: 'weak_password', reasons: ['pwned'] }).password).toBe(authErrors.passwordCommon);
    expect(authErrorToFields({ code: 'weak_password', reasons: ['length'] }).password).toBe(authErrors.passwordShort);
  });
});

describe('a code on its way (emailStep)', () => {
  const step: EmailStep = { for: 'reset', email: 'ada@example.com', sentAt: 1_000_000 };

  it('is the step for an hour, also after the page was loaded again', () => {
    expect(liveStep(step, 1_000_000 + 59 * 60_000)).toBe(step);
    expect(liveStep(step, 1_000_000 + 60 * 60_000)).toBeNull();
    expect(liveStep(null, 0)).toBeNull();
  });
  it('can be asked for again after a minute', () => {
    expect(resendIn(step, 1_000_000)).toBe(60);
    expect(resendIn(step, 1_000_000 + 59_500)).toBe(1);
    expect(resendIn(step, 1_000_000 + 60_000)).toBe(0);
  });
  it('is read however it is pasted', () => {
    expect(codeDigits(' 123 456\n')).toBe('123456');
    expect(codeDigits('12a3-4')).toBe('1234');
  });
});

describe('signInPictureHeight', () => {
  it('takes what the window leaves, within bounds', () => {
    expect([1200, 844, 667, 568, 300].map(signInPictureHeight)).toEqual([264, 264, 167, 92, 92]);
  });
});
