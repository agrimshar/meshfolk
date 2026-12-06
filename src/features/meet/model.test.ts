import { describe, expect, it } from 'vitest';

import {
  alreadyVM,
  BUMP_REPEAT_MS,
  connectLinkStep,
  connectedIsNew,
  connectedVM,
  countdownAnnouncement,
  countdownText,
  isOwnRedeemEcho,
  keptTokenStep,
  localExpiry,
  meetCopy,
  parseConnectToken,
  secondsLeft,
  shouldFetchCode,
  visibleCode,
  type LastConnected,
} from './model';

describe('my code: when to fetch (F21)', () => {
  const now = 1_000_000;
  const code = (leftMs: number) => ({ token: 't', expiresAt: now + leftMs });
  const base = { active: true, code: code(40_000), fetching: false, failedAt: null, rateLimited: false, now };
  it('fetches nothing while Meet is not active, even with no code', () => {
    expect(shouldFetchCode({ ...base, active: false, code: null })).toBe(false);
    expect(shouldFetchCode({ ...base, active: false, code: code(-5_000) })).toBe(false);
  });
  it('fetches when there is no code, or 3 s or less are left', () => {
    expect(shouldFetchCode({ ...base, code: null })).toBe(true);
    expect(shouldFetchCode({ ...base, code: code(3_000) })).toBe(true);
    expect(shouldFetchCode({ ...base, code: code(-60_000) })).toBe(true);
    expect(shouldFetchCode({ ...base, code: code(3_001) })).toBe(false);
    expect(shouldFetchCode(base)).toBe(false);
  });
  it('never starts a second fetch', () => {
    expect(shouldFetchCode({ ...base, code: null, fetching: true })).toBe(false);
  });
  it('waits 5 s after a failure and 60 s after rate_limited, then tries once more', () => {
    const failed = { ...base, code: null, failedAt: now };
    expect(shouldFetchCode({ ...failed, now: now + 4_999 })).toBe(false);
    expect(shouldFetchCode({ ...failed, now: now + 5_000 })).toBe(true);
    expect(shouldFetchCode({ ...failed, rateLimited: true, now: now + 59_999 })).toBe(false);
    expect(shouldFetchCode({ ...failed, rateLimited: true, now: now + 60_000 })).toBe(true);
  });
});

describe('my code: what shows', () => {
  const now = 1_000_000;
  it('hides a code in its last second', () => {
    const c = { token: 't', expiresAt: now + 1_001 };
    expect(visibleCode(c, now)).toBe(c);
    expect(visibleCode({ token: 't', expiresAt: now + 1_000 }, now)).toBeNull();
    expect(visibleCode(null, now)).toBeNull();
  });
});

describe('the echo of my own scan keeps my code', () => {
  const now = 1_000_000;
  it('is an echo only for the same person inside the window', () => {
    expect(isOwnRedeemEcho({ contactId: 'p', at: now - 1_000 }, 'p', now, 120_000)).toBe(true);
    expect(isOwnRedeemEcho({ contactId: 'p', at: now - 120_000 }, 'p', now, 120_000)).toBe(false);
    expect(isOwnRedeemEcho({ contactId: 'p', at: now }, 's', now, 120_000)).toBe(false);
    expect(isOwnRedeemEcho(null, 'p', now, 120_000)).toBe(false);
  });
});

describe('the Connected popup opens once per connection', () => {
  const windowMs = 120_000;
  const now = 1_000_000;
  const shown = (over: Partial<LastConnected> = {}): LastConnected => ({ contactId: 'priya', at: now - 1000, closed: false, ...over });
  const ask = (over: Partial<Parameters<typeof connectedIsNew>[0]> = {}) =>
    connectedIsNew({ contactId: 'priya', source: 'notification', showingId: null, last: null, now, windowMs, ...over });

  it('opens for a first notification or a scan', () => {
    expect(ask()).toBe(true);
    expect(ask({ source: 'scan' })).toBe(true);
  });
  it('never opens a second popup for the person it shows (scanner: redeem, then her own notification)', () => {
    expect(ask({ showingId: 'priya', last: shown() })).toBe(false);
    expect(ask({ source: 'scan', showingId: 'priya', last: shown() })).toBe(false);
  });
  it('ignores a notification for a popup already closed inside the window (late notification, reload)', () => {
    expect(ask({ last: shown({ closed: true }) })).toBe(false);
    expect(ask({ last: shown({ closed: true, at: now - windowMs + 1 }) })).toBe(false);
  });
  it('opens again after a reload that cut off a popup still open', () => {
    expect(ask({ last: shown({ closed: false }) })).toBe(true);
  });
  it('opens for another person, or for the same person after the window', () => {
    expect(ask({ contactId: 'sam', last: shown({ closed: true }) })).toBe(true);
    expect(ask({ contactId: 'sam', showingId: 'priya', last: shown() })).toBe(true);
    expect(ask({ last: shown({ closed: true, at: now - windowMs }) })).toBe(true);
  });
  it('opens for a deliberate scan even of a person just closed', () => {
    expect(ask({ source: 'scan', last: shown({ closed: true }) })).toBe(true);
    expect(ask({ source: 'scan', last: shown({ closed: true, at: now }) })).toBe(true);
  });
  it('opens for a first bump result, like a scan', () => {
    expect(ask({ source: 'bump' })).toBe(true);
    expect(ask({ source: 'bump', contactId: 'sam', last: shown({ closed: true, at: now }) })).toBe(true);
  });
  it('never opens a second bump popup for the person it shows', () => {
    expect(ask({ source: 'bump', showingId: 'priya', last: shown() })).toBe(false);
  });
  it('ignores a second bump result for the same person inside 5 s, closed or not', () => {
    expect(ask({ source: 'bump', last: shown({ closed: true, at: now - 1 }) })).toBe(false);
    expect(ask({ source: 'bump', last: shown({ closed: false, at: now - (BUMP_REPEAT_MS - 1) }) })).toBe(false);
  });
  it('opens a bump for the same person again after 5 s', () => {
    expect(ask({ source: 'bump', last: shown({ closed: true, at: now - BUMP_REPEAT_MS }) })).toBe(true);
  });
  it('ignores the notification that follows my own bump popup', () => {
    expect(ask({ showingId: 'priya', last: shown({ at: now }) })).toBe(false);
    expect(ask({ last: shown({ closed: true, at: now - BUMP_REPEAT_MS - 1 }) })).toBe(false);
  });
});

describe('the live code', () => {
  it('counts down in the frame words', () => {
    expect(countdownText(42)).toBe('New code in 42s');
    expect(countdownAnnouncement(42)).toBe('Your code. New code in 42 seconds.');
  });
  it('trusts the server expiry only when the clocks agree', () => {
    const received = Date.parse('2026-12-05T15:00:00Z');
    expect(localExpiry('2026-12-05T15:01:00Z', received)).toBe(Date.parse('2026-12-05T15:01:00Z'));
    // Server clock 5 minutes ahead: fall back to receipt + 59 s.
    expect(localExpiry('2026-12-05T15:06:00Z', received)).toBe(received + 59_000);
  });
  it('rounds seconds up and clamps to 0..60', () => {
    const now = 1_000_000;
    expect(secondsLeft(now + 41_200, now)).toBe(42);
    expect(secondsLeft(now - 5_000, now)).toBe(0);
    expect(secondsLeft(now + 120_000, now)).toBe(60);
  });
});

describe('parseConnectToken', () => {
  const token = 'AbCdEfGhIjKlMnOpQrStUv_-12';
  it('reads the token from any link with /c/<token>', () => {
    expect(parseConnectToken(`https://meshfolk.app/c/${token}`)).toBe(token);
    expect(parseConnectToken(`meshfolk://c/${token}`)).toBe(token);
    expect(parseConnectToken(`http://localhost:8081/c/${token}?x=1`)).toBe(token);
  });
  it('accepts a bare token and rejects other codes', () => {
    expect(parseConnectToken(token)).toBe(token);
    expect(parseConnectToken('https://example.com/menu')).toBeNull();
    expect(parseConnectToken('hello world')).toBeNull();
  });
});

describe('connectedVM (frame 17)', () => {
  it('titles the popup and marks shared tags', () => {
    const vm = connectedVM(
      { id: 'p', first_name: 'Priya', avatar: 2, bio: ' I know angel investors. ', tags: ['fundraising', 'startups'] },
      ['fundraising'],
    );
    expect(vm.title).toBe("You're connected with Priya");
    expect(vm.bio).toBe('I know angel investors.');
    expect(vm.tags).toEqual([
      { tag: 'fundraising', label: 'Fundraising', shared: true },
      { tag: 'startups', label: 'Startups', shared: false },
    ]);
    expect(vm.sayHelloLabel).toBe('Say hello');
  });
});

describe('a code opened as a link never connects by itself', () => {
  const ready = { token: 'abcdefghijklmnopqrstuvwxyz012345', framed: false, session: 'ready' as const };
  it('asks first when signed in; only "Connect" redeems', () => {
    expect(connectLinkStep(ready)).toBe('confirm');
  });
  it('does nothing at all inside a frame, whatever the session', () => {
    expect(connectLinkStep({ ...ready, framed: true })).toBe('nothing');
    expect(connectLinkStep({ ...ready, framed: true, session: 'signedOut' })).toBe('nothing');
    expect(connectLinkStep({ ...ready, framed: true, token: null })).toBe('nothing');
  });
  it('keeps the token while signed out or onboarding, and waits while the session loads', () => {
    expect(connectLinkStep({ ...ready, session: 'signedOut' })).toBe('keep');
    expect(connectLinkStep({ ...ready, session: 'needsOnboarding' })).toBe('keep');
    expect(connectLinkStep({ ...ready, session: 'loading' })).toBe('wait');
    expect(connectLinkStep({ ...ready, session: 'error' })).toBe('wait');
  });
  it('treats a link without a code as invalid, with no request', () => {
    expect(connectLinkStep({ ...ready, token: null })).toBe('invalid');
  });
  it('sends a kept token to the confirm within the code life (60 s), else says it expired', () => {
    const saved = 1_000_000;
    expect(keptTokenStep(saved, saved + 59_000)).toBe('confirm');
    expect(keptTokenStep(saved, saved + 60_000)).toBe('confirm');
    expect(keptTokenStep(saved, saved + 60_001)).toBe('expired');
    expect(keptTokenStep(saved, saved + 10 * 60_000)).toBe('expired');
  });
  it('has the words of the confirm', () => {
    expect(meetCopy.connectLink).toEqual({
      title: 'Connect with this person?',
      body: "Someone's code brought you here. Connect only if you are with them now.",
      confirm: 'Connect',
      cancel: 'Not now',
    });
  });
});

describe('connectedVM after an upgrade (F22)', () => {
  const priya = { id: 'p', first_name: 'Priya', avatar: 2, bio: 'I know angel investors.', tags: [] };
  it('adds the met line only for upgraded', () => {
    expect(connectedVM(priya, [], 'upgraded').metLine).toBe("You've met in person. You're fully connected now.");
    expect(connectedVM(priya, [], 'connected').metLine).toBeNull();
    expect(connectedVM(priya, [], 'reconnected').metLine).toBeNull();
    expect(connectedVM(priya).title).toBe("You're connected with Priya");
  });
});

describe('alreadyVM (F22)', () => {
  it('has the words of the popup and the toast', () => {
    const vm = alreadyVM({ id: 'p', first_name: 'Priya', avatar: 2 });
    expect(vm).toEqual({
      contactId: 'p',
      face: 2,
      title: "You're already connected with Priya",
      messageLabel: 'Message',
      viewProfileLabel: 'View profile',
      viewProfileAccessibilityLabel: "View Priya's profile",
    });
    expect(meetCopy.already.toast('Agrim')).toBe('Already connected with Agrim.');
  });
});
