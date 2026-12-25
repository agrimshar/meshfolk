import { describe, expect, it } from 'vitest';

import type { StoryFact } from '@/lib/api.types';

import {
  BUMP_REPEAT_MS,
  connectedIsNew,
  connectedVM,
  codeAnnouncement,
  countdownText,
  isOwnRedeemEcho,
  lastMetIn,
  localExpiry,
  metAgainVM,
  parseConnectToken,
  scannedVM,
  secondsLeft,
  shouldFetchCode,
  tieOf,
  visibleCode,
  withShown,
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
  it('remembers everyone it showed: a reload brings back neither of two people met inside the window', () => {
    const both = withShown([shown({ closed: true })], shown({ contactId: 'sam', at: now, closed: true }), windowMs);
    for (const contactId of ['priya', 'sam']) {
      expect(ask({ contactId, last: both.find((one) => one.contactId === contactId) ?? null }), contactId).toBe(false);
    }
  });
  it('keeps one popup open at a time, one line for each person, and nothing older than the window', () => {
    const list = withShown(
      [shown({ closed: false }), shown({ contactId: 'leo', at: now - windowMs })],
      shown({ contactId: 'sam', at: now }),
      windowMs,
    );
    expect(list).toEqual([shown({ contactId: 'sam', at: now }), shown({ closed: true })]);
    expect(withShown(list, shown({ at: now }), windowMs).map((one) => one.contactId)).toEqual(['priya', 'sam']);
  });
});

describe('the live code', () => {
  it('counts down in the frame words', () => {
    expect(countdownText(42)).toBe('New code in 42s');
    // Said once and then left on the page for a screen reader: a time in it would soon be wrong.
    expect(codeAnnouncement).not.toMatch(/\d/);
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

describe('connectedVM after an upgrade (F22)', () => {
  const priya = { id: 'p', first_name: 'Priya', avatar: 2, bio: 'I know angel investors.', tags: [] };
  it('adds the met line only for upgraded', () => {
    expect(connectedVM(priya, [], 'upgraded').metLine).toBe("You've met in person. You're fully connected now.");
    expect(connectedVM(priya, [], 'connected').metLine).toBeNull();
    expect(connectedVM(priya, [], 'reconnected').metLine).toBeNull();
    expect(connectedVM(priya).title).toBe("You're connected with Priya");
  });
});

describe('someone I know already (F22, Met again)', () => {
  const sam = { id: 's', first_name: 'Sam', avatar: 2 };
  const now = new Date(2026, 11, 24, 18, 0);
  const on = (...at: [number, number, number, number?]) => new Date(at[0], at[1], at[2], at[3] ?? 12).toISOString();

  it('a new day: the date we last met, and nothing private', () => {
    expect(metAgainVM(sam, { metAgain: true, lastMetAt: on(2026, 10, 20) }, now)).toEqual({
      contactId: 's', firstName: 'Sam', face: 2,
      title: 'Good to see you again', line: 'You last met Sam on Nov 20.',
      doneLabel: 'Done', messageLabel: 'Message', messageAccessibilityLabel: 'Message Sam',
    });
  });
  it('says the day the way people do', () => {
    const line = (at: string) => metAgainVM(sam, { metAgain: true, lastMetAt: at }, now).line;
    expect(line(on(2026, 11, 23))).toBe('You last met Sam yesterday.');
    expect(line(on(2026, 11, 24, 5))).toBe('You last met Sam earlier today.');
    expect(line(on(2025, 10, 20))).toBe('You last met Sam on Nov 20, 2025.');
  });
  it('a second scan the same day recorded nothing, so it claims nothing', () => {
    const vm = metAgainVM(sam, { metAgain: false, lastMetAt: on(2026, 10, 20) }, now);
    expect([vm.title, vm.line]).toEqual(["You're already connected with Sam", null]);
  });
  it('the owner finds the day before in our story', () => {
    const fact = (kind: StoryFact['kind'], at: string): StoryFact => ({ kind, at, person: null, how: null });
    expect(lastMetIn([fact('met', 'a'), fact('introduced_me', 'b'), fact('met_again', 'c')])).toBe('a');
    expect(lastMetIn([fact('introduced_by', 'a'), fact('met', 'b')])).toBeNull();
  });
});

describe('the card on Scan', () => {
  const contact = { id: 'p', first_name: 'Priya', avatar: 3, bio: 'Raised two rounds.', tags: ['fundraising'], connected_at: '2026-12-24T10:00:00Z' };
  it('a new person: celebrates, and says hello', () => {
    expect(scannedVM({ outcome: 'connected', contact, met_again: false, last_met_at: null })).toMatchObject({
      firstName: 'Priya', title: "You're connected with Priya", line: null, fresh: true, chatLabel: 'Say hello', chatAccessibilityLabel: 'Say hello to Priya',
    });
  });
  it('someone I know: no celebration', () => {
    expect(scannedVM({ outcome: 'already', contact, met_again: true, last_met_at: '2026-01-05T12:00:00Z' })).toMatchObject({
      firstName: 'Priya', title: 'Good to see you again', fresh: false, chatLabel: 'Message',
    });
  });
});

describe('the picture of two people who just met', () => {
  const sam = { id: 'a1', face: 2, name: 'Sam' };
  const priya = { id: 'b2', face: 7, name: 'Priya' };
  const [onSams, onPriyas] = [tieOf(sam, priya), tieOf(priya, sam)];
  it('is the same on both phones: the same faces in the same places, tied by the same knot', () => {
    expect(onSams.people.map((p) => p.face)).toEqual([2, 7]);
    expect(onPriyas.people.map((p) => p.face)).toEqual([2, 7]);
    expect(onSams.seed).toBe(onPriyas.seed);
  });
  it('only who is "You" differs', () => {
    expect(onSams.people.map((p) => p.name)).toEqual(['You', 'Priya']);
    expect(onPriyas.people.map((p) => p.name)).toEqual(['Sam', 'You']);
    expect([onSams.them, onPriyas.them]).toEqual([1, 0]);
  });
});
