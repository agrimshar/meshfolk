import { describe, expect, it } from 'vitest';

import {
  codeTick,
  connectLinkStep,
  connectedIsNew,
  connectedVM,
  countdownAnnouncement,
  countdownText,
  keptTokenStep,
  localExpiry,
  meetCopy,
  parseConnectToken,
  secondsLeft,
  type LastConnected,
} from './model';

describe('the code schedule', () => {
  const idle = { hasNext: false, loading: false, retryDue: true };
  it('loads a code when there is none, unless one is loading or a failure is backing off', () => {
    expect(codeTick({ ...idle, left: null })).toBe('load');
    expect(codeTick({ ...idle, left: null, loading: true })).toBe('wait');
    expect(codeTick({ ...idle, left: null, retryDue: false })).toBe('wait');
  });
  it('waits while the code has time', () => {
    expect(codeTick({ ...idle, left: 60 })).toBe('wait');
    expect(codeTick({ ...idle, left: 5 })).toBe('wait');
  });
  it('loads the next code 3 s before the switch, once', () => {
    expect(codeTick({ ...idle, left: 4 })).toBe('prefetch');
    expect(codeTick({ ...idle, left: 2 })).toBe('prefetch');
    expect(codeTick({ ...idle, left: 4, hasNext: true })).toBe('wait');
    expect(codeTick({ ...idle, left: 3, loading: true })).toBe('wait');
    expect(codeTick({ ...idle, left: 3, retryDue: false })).toBe('wait');
  });
  it('switches with 1 s left, with or without the next code', () => {
    expect(codeTick({ ...idle, left: 1, hasNext: true })).toBe('advance');
    expect(codeTick({ ...idle, left: 1 })).toBe('advance');
    expect(codeTick({ ...idle, left: 0, loading: true })).toBe('advance');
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
