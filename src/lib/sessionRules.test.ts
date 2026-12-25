import { describe, expect, it } from 'vitest';

import { askAgainAfter, localExpiry, mustForget, renewalOf, tokenAge, wantsNewToken } from './sessionRules';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const at = (iso: string) => Date.parse(iso) / 1000;

describe('what an answer to "new tokens, please" means', () => {
  it.each([
    ['offline', { status: 0 }, 'later'],
    ['no answer in time', { status: 0, message: 'No answer in time' }, 'later'],
    ['the service is down', { status: 503 }, 'later'],
    ['the service fails and names a session', { status: 500, code: 'session_not_found' }, 'later'],
    ['too many phones behind one address', { status: 429, code: 'over_request_rate_limit' }, 'later'],
    ['two renewals at once', { status: 409, code: 'conflict' }, 'later'],
    ['a login page of some Wi-Fi, said to be fine', { status: 200 }, 'later'],
    ['a login page of some Wi-Fi, refusing', { status: 403 }, 'later'],
    ['a wrong key for the project', { status: 401, message: 'Invalid API key' }, 'later'],
    ['a hook of ours refuses', { status: 400, code: 'hook_payload_invalid' }, 'later'],
    ['new tokens', { status: 200, hasTokens: true }, 'renewed'],
    ['signed out elsewhere', { status: 400, code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' }, 'refused'],
    ['used before', { status: 400, code: 'refresh_token_already_used' }, 'refused'],
    ['the session was ended', { status: 403, code: 'session_not_found' }, 'refused'],
    ['the account is gone', { status: 403, code: 'user_not_found' }, 'refused'],
    ['a code that is new here, in the words we know', { status: 400, code: 'something_new', message: 'Invalid Refresh Token: Session Expired' }, 'refused'],
    ['not a token at all', { status: 400, code: 'validation_failed', message: 'Refresh token is not valid' }, 'refused'],
  ])('%s: %o is %s', (_, answer, meaning) => {
    expect(renewalOf(answer)).toBe(meaning);
  });
});

describe('a call that comes back', () => {
  it('asks for a new token on 401, and on 403 only from the auth server', () => {
    expect(wantsNewToken(401, false)).toBe(true);
    expect(wantsNewToken(403, false)).toBe(false);
    expect(wantsNewToken(403, true)).toBe(true);
    for (const status of [200, 400, 404, 429, 500, 503]) expect(wantsNewToken(status, true)).toBe(false);
  });
});

describe('the age of a token', () => {
  it('is renewed two minutes before its end, and never used at it', () => {
    const inSeconds = (s: number) => tokenAge(NOW / 1000 + s, NOW);
    expect([3600, 121].map(inSeconds)).toEqual(['good', 'good']);
    expect([119, 11].map(inSeconds)).toEqual(['soon', 'soon']);
    expect([9, 0, -3600].map(inSeconds)).toEqual(['out', 'out', 'out']);
    expect(tokenAge(undefined, NOW)).toBe('out');
  });

  it('goes by how long it lives, so a slow and a fast clock see one hour too', () => {
    const claims = { iat: at('2026-12-24T10:00:00Z'), exp: at('2026-12-24T11:00:00Z') };
    for (const clock of ['2026-12-24T10:00:00Z', '2026-12-24T09:50:00Z', '2026-12-24T12:00:00Z', '2026-01-01T00:00:00Z']) {
      const received = Date.parse(clock);
      const expiresAt = localExpiry(claims, received);
      expect(tokenAge(expiresAt, received)).toBe('good');
      expect(tokenAge(expiresAt, received + 57 * 60_000)).toBe('good');
      expect(tokenAge(expiresAt, received + 61 * 60_000)).toBe('out');
    }
    expect(localExpiry(null, NOW)).toBe(NOW / 1000 + 3600);
    expect(localExpiry({ iat: 'x', exp: 5 }, NOW)).toBe(NOW / 1000 + 3600);
  });
});

describe('asking again', () => {
  it('waits longer the second time, and spreads the phones of one room', () => {
    expect([0, 1].map((r) => askAgainAfter(1, 503, null, r))).toEqual([10_500, 19_500]);
    expect([0, 1].map((r) => askAgainAfter(4, 0, null, r))).toEqual([21_000, 39_000]);
    expect([0, 1].map((r) => askAgainAfter(1, 429, null, r))).toEqual([30_000, 60_000]);
    expect(askAgainAfter(1, 429, '120', 0)).toBe(120_000);
    expect(askAgainAfter(1, 429, 'Thu, 24 Dec 2026 11:00:00 GMT', 0)).toBe(30_000);
  });
});

describe('whose things are on the device', () => {
  it.each([
    ['a visitor who never signed in', null, null, false],
    ['a visitor signs in: the kept code and the email step stay', null, 'agrim', false],
    ['the same person', 'agrim', 'agrim', false],
    ['signed out, or signed out elsewhere while the app was closed', 'agrim', null, true],
    ['another person', 'agrim', 'priya', true],
  ])('%s', (_, owner, person, forget) => {
    expect(mustForget(owner, person)).toBe(forget);
  });
});
