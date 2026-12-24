import { describe, expect, it } from 'vitest';

import {
  afterSignIn,
  appStoreLink,
  CLAIM_LIFETIME_MS,
  claimIsGood,
  claimUntil,
  joinIsOver,
  linkCopy,
  linkView,
  shouldClaim,
  waitingUntil,
  type KeptCode,
} from './linkModel';

const NOW = new Date(2026, 11, 24, 21, 40).getTime();
const TOKEN = 'abcdefghijklmnopqrstuvwxyz';
const kept = (more: Partial<KeptCode> = {}): KeptCode => ({
  token: TOKEN, claim: 'c'.repeat(64), until: NOW + 60_000, joining: true, askedAt: null, ...more,
});

describe('using the code up', () => {
  const page = { token: TOKEN, framed: false, visible: true, keptRead: true, session: 'signedOut' as const, kept: null };

  it('once, when a person looks at the page, signed out, half way or signed in', () => {
    for (const session of ['signedOut', 'needsOnboarding', 'ready'] as const) expect(shouldClaim({ ...page, session })).toBe(true);
  });
  it('never on a page nobody sees: prerendered, in a background tab, or in a frame', () => {
    expect(shouldClaim({ ...page, visible: false })).toBe(false);
    expect(shouldClaim({ ...page, framed: true })).toBe(false);
  });
  it('not before the session and the kept code are known, nor for something that is no code', () => {
    expect(shouldClaim({ ...page, session: 'loading' })).toBe(false);
    expect(shouldClaim({ ...page, keptRead: false })).toBe(false);
    expect(shouldClaim({ ...page, token: null })).toBe(false);
  });
  it('never twice: not after a reload, not for a code that was over', () => {
    expect(shouldClaim({ ...page, kept: kept() })).toBe(false);
    expect(shouldClaim({ ...page, kept: kept({ claim: null }) })).toBe(false);
  });
  it('a newer code takes the place of the kept one', () => {
    expect(shouldClaim({ ...page, kept: kept({ token: 'another-code-of-someone' }) })).toBe(true);
  });
});

describe('the claim', () => {
  it('lasts to the time the server says', () => {
    expect(claimUntil(new Date(NOW + CLAIM_LIFETIME_MS - 200).toISOString(), NOW)).toBe(NOW + CLAIM_LIFETIME_MS - 200);
  });
  it('on a device with a wrong clock: 29 minutes from now', () => {
    expect(claimUntil(new Date(NOW + 5 * CLAIM_LIFETIME_MS).toISOString(), NOW)).toBe(NOW + CLAIM_LIFETIME_MS - 60_000);
    expect(claimUntil('nonsense', NOW)).toBe(NOW + CLAIM_LIFETIME_MS - 60_000);
  });
  it('is good until its time is over or it was used to ask', () => {
    expect(claimIsGood(kept(), NOW)).toBe(true);
    expect(claimIsGood(kept(), NOW + 60_000)).toBe(false);
    expect(claimIsGood(kept({ askedAt: NOW }), NOW)).toBe(false);
    expect(claimIsGood(kept({ claim: null }), NOW)).toBe(false);
    expect(claimIsGood(null, NOW)).toBe(false);
  });
});

describe('what the page shows', () => {
  const at = { token: TOKEN, framed: false, keptRead: true, session: 'ready' as const, kept: kept(), now: NOW };

  it('nothing in a frame, whatever else is true', () => {
    for (const session of ['signedOut', 'ready', 'loading'] as const) expect(linkView({ ...at, framed: true, session }).view).toBe('nothing');
  });
  it('waits for the session and for what the device kept', () => {
    expect(linkView({ ...at, session: 'loading' }).view).toBe('wait');
    expect(linkView({ ...at, keptRead: false }).view).toBe('wait');
  });
  it('signed out: join, also when the code is over or no code at all', () => {
    for (const k of [null, kept(), kept({ claim: null })]) expect(linkView({ ...at, session: 'signedOut', kept: k }).view).toBe('join');
    expect(linkView({ ...at, session: 'signedOut', token: null, kept: null }).view).toBe('join');
  });
  it('signed in: connect at once, and the press waits for the claim', () => {
    expect(linkView({ ...at, kept: null })).toEqual({ view: 'connect', held: false });
    expect(linkView(at)).toEqual({ view: 'connect', held: true });
  });
  it('asked: waiting, long after the 30 minutes', () => {
    expect(linkView({ ...at, kept: kept({ askedAt: NOW - 3 * CLAIM_LIFETIME_MS, until: NOW - 1 }) }).view).toBe('waiting');
  });
  it('over: a dead code, a claim that ran out, a link that holds no code', () => {
    expect(linkView({ ...at, kept: kept({ claim: null }) }).view).toBe('over');
    expect(linkView({ ...at, kept: kept({ until: NOW }) }).view).toBe('over');
    expect(linkView({ ...at, token: null, kept: null }).view).toBe('over');
  });
  it('a kept claim for another code says nothing about this one', () => {
    expect(linkView({ ...at, kept: kept({ token: 'another-code-of-someone' }) })).toEqual({ view: 'connect', held: false });
  });
  it('the join page says the code is over only when it knows', () => {
    expect(joinIsOver(TOKEN, null, NOW)).toBe(false);
    expect(joinIsOver(TOKEN, kept(), NOW)).toBe(false);
    expect(joinIsOver(TOKEN, kept({ claim: null }), NOW)).toBe(true);
    expect(joinIsOver(null, null, NOW)).toBe(true);
  });
});

describe('once the person is in', () => {
  it('a good claim leads to its page, asked or over do not', () => {
    expect(afterSignIn(kept(), NOW)).toBe('connect');
    expect(afterSignIn(kept({ askedAt: NOW - 1 }), NOW)).toBe('asked');
  });
  it('who joined because of a code that is over is told what to do now; who had an account is not', () => {
    expect(afterSignIn(kept({ claim: null }), NOW)).toBe('arrive');
    expect(afterSignIn(kept({ until: NOW - 1 }), NOW)).toBe('arrive');
    expect(afterSignIn(kept({ claim: null, joining: false }), NOW)).toBe('forget');
  });
});

describe('words', () => {
  it('says until when the owner can answer', () => {
    expect(waitingUntil(null, NOW, NOW)).toBe("You don't have to wait here. They have until 9:40\u00a0PM tomorrow.");
    expect(waitingUntil(new Date(NOW + 60_000).toISOString(), NOW - 1, NOW)).toBe("You don't have to wait here. They have until 9:41\u00a0PM today.");
  });
  it('never names the owner, never uses a banned word', () => {
    const words = JSON.stringify(linkCopy, (_, v: unknown) => (typeof v === 'function' ? String((v as (x: string) => string)('Nora')) : v));
    expect(words).not.toMatch(/verified|trusted|secure|proves|friend|follower|profile|declined|rejected|expired|!/i);
  });
});

describe('Get the app', () => {
  const stores = { ios: 'https://apps.apple.com/app/id1', android: 'https://play.google.com/store/apps/details?id=x' };
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)';
  it('the store of the phone in hand', () => {
    expect(appStoreLink({ web: true, userAgent: iphone, ...stores })).toBe(stores.ios);
    expect(appStoreLink({ web: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10)', ...stores })).toBe(stores.android);
  });
  it('nothing on a computer, in the app, or without a store page', () => {
    expect(appStoreLink({ web: true, userAgent: 'Mozilla/5.0 (Macintosh)', ...stores })).toBeNull();
    expect(appStoreLink({ web: false, userAgent: iphone, ...stores })).toBeNull();
    expect(appStoreLink({ web: true, userAgent: iphone, ios: null, android: null })).toBeNull();
  });
});
