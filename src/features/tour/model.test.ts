import { describe, expect, it } from 'vitest';

import {
  CARD_GAP,
  DRAWN_OUTSIDE,
  grow,
  HOLE_PAD,
  holeFor,
  inside,
  isTourPath,
  needsServerMark,
  placeCard,
  revealDelta,
  scrimPath,
  shouldAutoStart,
  shouldEndRun,
  TOUR_STEPS,
  tourCopy,
  tourKeyAction,
  type AutoStartInput,
  type Rect,
} from './model';

describe('the six steps (handoff F17)', () => {
  it('run in this order, on these tabs, with these words', () => {
    expect(TOUR_STEPS.map((s) => [s.path, s.title, s.sentence])).toEqual([
      ['/meet', 'Your code', "Show it to someone you've just met. It changes every minute."],
      ['/meet', 'Scan theirs', 'One scan connects you both.'],
      ['/network', 'Your people', 'Everyone you meet grows from here. Tap yourself for your profile and settings.'],
      ['/network', 'Ask for help', 'Say what you need. AI finds who in your network can help.'],
      ['/inbox', 'Chats and requests', 'Introductions and messages land here.'],
      ['/network', "Everyone you've met", 'Find anyone in one list.'],
    ]);
  });
  it('point at the code, Scan, your face (or the avatar when nobody is met), the search bar, the segments, All people', () => {
    expect(TOUR_STEPS.map((s) => s.targets)).toEqual([
      ['meetCode'],
      ['meetScan'],
      ['networkMe', 'networkProfile'],
      ['networkSearch'],
      ['inboxSegments'],
      ['networkAllPeople'],
    ]);
  });
  it('let the tap through where the target stays on its screen, and take it where it would leave', () => {
    expect(TOUR_STEPS.map((s) => s.tap)).toEqual(['pass', 'catch', 'catch', 'catch', 'pass', 'pass']);
  });
  it('count "2 of 6" and name the buttons', () => {
    expect(TOUR_STEPS.map((_, i) => tourCopy.count(i))).toEqual(['1 of 6', '2 of 6', '3 of 6', '4 of 6', '5 of 6', '6 of 6']);
    expect([tourCopy.next, tourCopy.done, tourCopy.back, tourCopy.skip, tourCopy.replay]).toEqual(['Next', 'Done', 'Back', 'Skip tour', 'Replay tour']);
  });
  it('use none of the banned words', () => {
    const words = TOUR_STEPS.flatMap((s) => [s.title, s.sentence]).join(' ').toLowerCase();
    for (const banned of ['verified', 'trusted', 'secure', 'proves', 'friends', 'followers', 'declined', 'rejected', 'expired']) {
      expect(words).not.toContain(banned);
    }
  });
});

describe('isTourPath', () => {
  it('is true on the three tab roots only', () => {
    expect(['/meet', '/network', '/inbox'].every(isTourPath)).toBe(true);
    expect(['/meet/scan', '/network/people', '/inbox/past-requests', '/profile', '/chat/x', '/c/abc', '/'].some(isTourPath)).toBe(false);
  });
});

describe('holeFor: the cut-out', () => {
  const band = { top: 0, bottom: 476 };
  it('is the target plus 8px on every side', () => {
    expect(holeFor({ x: 40, y: 100, width: 240, height: 240 }, HOLE_PAD, band)).toEqual({ x: 32, y: 92, width: 256, height: 256 });
  });
  it('is cut at the tab bar, so a tap never reaches it', () => {
    expect(holeFor({ x: 24, y: 440, width: 272, height: 56 }, HOLE_PAD, band)).toEqual({ x: 16, y: 432, width: 288, height: 44 });
  });
  it('is cut at the top of the screen', () => {
    expect(holeFor({ x: 0, y: 2, width: 10, height: 10 }, HOLE_PAD, band)?.y).toBe(0);
  });
  it('is null when the target is all under the tab bar', () => {
    expect(holeFor({ x: 24, y: 570, width: 272, height: 56 }, HOLE_PAD, band)).toBeNull();
  });
});

describe('the cut-out goes round what the target draws', () => {
  it('You in the bloom: the 80px face and its glow ring (24px), then 8px (measured on an iPhone 17e: face at 155,380)', () => {
    const face = { x: 155, y: 380, width: 80, height: 80 };
    expect(holeFor(grow(face, DRAWN_OUTSIDE.networkMe), HOLE_PAD, { top: 0, bottom: 760 })).toEqual({ x: 123, y: 348, width: 144, height: 144 });
  });
  it('the glow ring round You (24px) and the 1px glass ring are all that draws outside a target', () => {
    expect(DRAWN_OUTSIDE).toEqual({ meetCode: 0, meetScan: 0, networkMe: 24, networkProfile: 0, networkSearch: 1, inboxSegments: 0, networkAllPeople: 1 });
  });
  it('grow keeps the centre', () => {
    expect(grow({ x: 16, y: 56, width: 358, height: 56 }, 1)).toEqual({ x: 15, y: 55, width: 360, height: 58 });
    expect(grow({ x: 16, y: 56, width: 358, height: 56 }, 0)).toEqual({ x: 16, y: 56, width: 358, height: 56 });
  });
});

describe('placeCard', () => {
  // 320x568 on the web (no insets): the card may sit from 8 to 560.
  const area = { top: 8, bottom: 560 };
  it('goes below the cut-out when it fits', () => {
    expect(placeCard({ x: 16, y: 48, width: 288, height: 72 }, 186, area)).toEqual({ top: 48 + 72 + CARD_GAP, side: 'below' });
  });
  it('goes above when only that fits', () => {
    expect(placeCard({ x: 16, y: 372, width: 288, height: 72 }, 186, area)).toEqual({ top: 372 - CARD_GAP - 186, side: 'above' });
  });
  it('is centred when there is no cut-out', () => {
    expect(placeCard(null, 186, area)).toEqual({ top: (8 + 560 - 186) / 2, side: 'centre' });
  });
  it('takes the side with more room, on screen, when it fits on neither (a large text size)', () => {
    const place = placeCard({ x: 32, y: 150, width: 256, height: 256 }, 300, area);
    expect(place.side).toBe('overlap');
    expect(place.top).toBeGreaterThanOrEqual(area.top);
    expect(place.top + 300).toBeLessThanOrEqual(area.bottom);
  });
});

describe('revealDelta: Meet scrolls so the card fits next to its cut-out', () => {
  const area = { top: 8, bottom: 560 };
  // Meet at 320x568 with the frame's sizes, as before brief 11 fitted it (meetLayout.ts): the
  // cases stand for any phone where the code or Scan starts too low. The scroll view starts at
  // 64; the tab bar starts at 476.
  const view = { top: 64, bottom: 476 };
  const card = 186;
  const fits = (hole: Rect, delta: number) => {
    const moved = { ...hole, y: hole.y - delta };
    const place = placeCard(moved, card, area);
    return place.side !== 'overlap' && moved.y >= view.top && moved.y + moved.height <= view.bottom;
  };
  it('does not scroll when the card fits already', () => {
    expect(revealDelta({ x: 32, y: 136, width: 256, height: 256 }, 150, area, view)).toBe(0);
  });
  it('scrolls the code up until the card fits below it (a met account, 320x568)', () => {
    // The code square at 182 (the peeker and title above it): hole 174..430.
    const hole = { x: 32, y: 174, width: 256, height: 256 };
    const delta = revealDelta(hole, card, area, view);
    expect(delta).toBeGreaterThan(0);
    expect(fits(hole, delta)).toBe(true);
  });
  it('brings Scan up from under the tab bar (a new account, 320x568)', () => {
    const hole = { x: 16, y: 562, width: 288, height: 72 };
    const delta = revealDelta(hole, card, area, view);
    expect(fits(hole, delta)).toBe(true);
  });
  it('puts the card above the code when the scroll range leaves no room below (a new account, 320x568)', () => {
    // Measured in Chromium and WebKit: the code's cut-out at 246 with Meet at the top, and
    // Meet can scroll 110px. Below would need 140.
    const hole = { x: 32, y: 246, width: 256, height: 256 };
    const delta = revealDelta(hole, card, area, view, { min: 0, max: 110 });
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThanOrEqual(110);
    expect(fits(hole, delta)).toBe(true);
    expect(placeCard({ ...hole, y: hole.y - delta }, card, area).side).toBe('above');
  });
  it('stays in the scroll range when nothing fits', () => {
    const hole = { x: 32, y: 246, width: 256, height: 256 };
    expect(revealDelta(hole, 400, area, view, { min: -20, max: 30 })).toBe(30);
  });
  it('never moves the cut-out above the top of the scroll view', () => {
    const hole = { x: 32, y: 300, width: 256, height: 400 };
    expect(hole.y - revealDelta(hole, card, area, view)).toBe(view.top);
  });
});

describe('scrimPath', () => {
  it('is the plain box without a cut-out', () => {
    expect(scrimPath(390, 844, 0, 0, 0, 0, 24)).toBe('M0 0H390V844H0Z');
  });
  it('adds a rounded rectangle (even-odd) for the cut-out', () => {
    expect(scrimPath(390, 844, 10, 20, 100, 60, 24)).toBe(
      'M0 0H390V844H0ZM34 20H86A24 24 0 0 1 110 44V56A24 24 0 0 1 86 80H34A24 24 0 0 1 10 56V44A24 24 0 0 1 34 20Z',
    );
  });
  it('keeps the radius at most half the side: a 48px cut-out is a circle', () => {
    expect(scrimPath(100, 100, 0, 0, 48, 48, 24)).toContain('A24 24');
    expect(scrimPath(100, 100, 0, 0, 30, 48, 24)).toContain('A15 15');
  });
});

describe('inside', () => {
  it('reads a point in a rectangle, edges included; null is never hit', () => {
    const r = { x: 10, y: 10, width: 20, height: 20 };
    expect([inside(r, 10, 10), inside(r, 30, 30), inside(r, 31, 20), inside(null, 0, 0)]).toEqual([true, true, false, false]);
  });
});

describe('tourKeyAction (web keys)', () => {
  it('Enter Next on the card, Escape Skip tour, Left Back, Right Next', () => {
    expect(tourKeyAction({ key: 'Enter' }, false)).toBe('next');
    expect(tourKeyAction({ key: 'Escape' }, false)).toBe('skip');
    expect(tourKeyAction({ key: 'ArrowLeft' }, false)).toBe('back');
    expect(tourKeyAction({ key: 'ArrowRight' }, false)).toBe('next');
  });
  it('leaves Enter to a focused button, Shift+Enter, IME and repeats alone', () => {
    expect(tourKeyAction({ key: 'Enter' }, true)).toBeNull();
    expect(tourKeyAction({ key: 'Enter', shiftKey: true }, false)).toBeNull();
    expect(tourKeyAction({ key: 'Enter', isComposing: true }, false)).toBeNull();
    expect(tourKeyAction({ key: 'Enter', keyCode: 229 }, false)).toBeNull();
    expect(tourKeyAction({ key: 'ArrowRight', repeat: true }, false)).toBeNull();
    expect(tourKeyAction({ key: 'ArrowRight', altKey: true }, false)).toBeNull();
  });
  it("blocks Network's search shortcuts under the scrim", () => {
    expect(tourKeyAction({ key: '/' }, false)).toBe('block');
    expect(tourKeyAction({ key: 'k', metaKey: true }, false)).toBe('block');
    expect(tourKeyAction({ key: 'K', ctrlKey: true }, true)).toBe('block');
    expect(tourKeyAction({ key: 'a' }, false)).toBeNull();
  });
});

describe('shouldAutoStart: once per account', () => {
  const fresh: AutoStartInput = {
    onboarded: true,
    userId: 'me',
    tourDoneAt: null,
    profileFetch: 'idle',
    localRead: true,
    localDoneFor: null,
    endedFor: null,
    running: false,
    path: '/meet',
  };
  it('starts right after onboarding, on Meet', () => {
    expect(shouldAutoStart(fresh)).toBe(true);
  });
  it('never after Skip or Done: on the server, on this device, or in this session', () => {
    expect(shouldAutoStart({ ...fresh, tourDoneAt: '2026-12-06T10:00:00Z' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, localDoneFor: 'me' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, endedFor: 'me' })).toBe(false);
  });
  it('another account finishing on this device does not count', () => {
    expect(shouldAutoStart({ ...fresh, localDoneFor: 'someone-else', endedFor: 'someone-else' })).toBe(true);
  });
  it('waits for the profile to load (or for the network to load it), the device to be read, and a tab root', () => {
    expect(shouldAutoStart({ ...fresh, profileFetch: 'fetching' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, profileFetch: 'paused' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, localRead: false })).toBe(false);
    expect(shouldAutoStart({ ...fresh, path: '/profile' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, path: '/c/abc' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, path: '/meet/scan' })).toBe(false);
    expect(shouldAutoStart({ ...fresh, path: '/network' })).toBe(true);
  });
  it('not while onboarding, signed out, or already running', () => {
    expect(shouldAutoStart({ ...fresh, onboarded: false, tourDoneAt: undefined })).toBe(false);
    expect(shouldAutoStart({ ...fresh, userId: undefined })).toBe(false);
    expect(shouldAutoStart({ ...fresh, running: true })).toBe(false);
  });
});

describe('needsServerMark: send mark_tour_done again', () => {
  it('when this device finished it and the server does not know', () => {
    expect(needsServerMark({ userId: 'me', tourDoneAt: null, localDoneFor: 'me', endedFor: null })).toBe(true);
    expect(needsServerMark({ userId: 'me', tourDoneAt: null, localDoneFor: null, endedFor: 'me' })).toBe(true);
  });
  it('never when the server knows, or nothing was finished here', () => {
    expect(needsServerMark({ userId: 'me', tourDoneAt: '2026-12-06T10:00:00Z', localDoneFor: 'me', endedFor: 'me' })).toBe(false);
    expect(needsServerMark({ userId: 'me', tourDoneAt: null, localDoneFor: 'other', endedFor: null })).toBe(false);
    expect(needsServerMark({ userId: undefined, tourDoneAt: null, localDoneFor: 'me', endedFor: 'me' })).toBe(false);
  });
});

// Brief 12, finding 3: can the tour start by itself when it must not? Each case is the state
// useTour reads at that moment. What sets it: sign out clears meshfolk.tourDone, endedFor and
// the cache (src/features/auth/session.tsx); refreshAfterRestore fetches the profile again at
// every start (src/lib/query.ts), so profileFetch is 'fetching' (or 'paused' offline) until the
// server answers; the replay and every run live in memory only (hooks.ts).
describe('the tour starts by itself only when it must', () => {
  const ME = 'me';
  const DONE = '2026-12-06T10:00:00Z';
  const at = (over: Partial<AutoStartInput>): AutoStartInput => ({
    onboarded: true,
    userId: ME,
    tourDoneAt: null,
    profileFetch: 'idle',
    localRead: true,
    localDoneFor: null,
    endedFor: null,
    running: false,
    path: '/meet',
    ...over,
  });

  it('(a) Replay, the app closed mid-tour, opened again: no tour (the replay was in memory; the account is done)', () => {
    // Done on the server, never on this device (a seed marks it on the server only).
    expect(shouldAutoStart(at({ tourDoneAt: DONE, profileFetch: 'fetching' }))).toBe(false);
    expect(shouldAutoStart(at({ tourDoneAt: DONE }))).toBe(false);
    // Done here while offline: the server does not know yet, the device does.
    expect(shouldAutoStart(at({ localDoneFor: ME }))).toBe(false);
  });

  it('(b) a second account on this device, either order: sign out forgets the first; each is judged on its own', () => {
    // A finished it, signed out (meshfolk.tourDone and endedFor cleared), B signs in.
    expect(shouldAutoStart(at({ userId: 'b', tourDoneAt: DONE }))).toBe(false); // B done elsewhere
    expect(shouldAutoStart(at({ userId: 'b', tourDoneAt: DONE, profileFetch: 'fetching' }))).toBe(false);
    expect(shouldAutoStart(at({ userId: 'b' }))).toBe(true); // B is new: once, after onboarding
    // Back to A after B: the server remembers A.
    expect(shouldAutoStart(at({ userId: 'a', tourDoneAt: DONE }))).toBe(false);
    // Had nothing been cleared, the other account's marks still would not count.
    expect(shouldAutoStart(at({ userId: 'b', localDoneFor: 'a', endedFor: 'a' }))).toBe(true);
  });

  it('(c) the stored cache says "not done", the server says done: the tour waits for the server and stays closed', () => {
    // At start the restored "not done" shows while the profile is fetched again.
    expect(shouldAutoStart(at({ tourDoneAt: null, profileFetch: 'fetching' }))).toBe(false);
    // The answer.
    expect(shouldAutoStart(at({ tourDoneAt: DONE }))).toBe(false);
  });

  it('(c) the stored cache says done, the server says "not done" (only a seed with --tour does this): it starts once the server answers', () => {
    expect(shouldAutoStart(at({ tourDoneAt: DONE, profileFetch: 'fetching' }))).toBe(false);
    expect(shouldAutoStart(at({ tourDoneAt: null }))).toBe(true);
    // Unless this device finished it: then the app sends mark_tour_done again.
    expect(shouldAutoStart(at({ tourDoneAt: null, localDoneFor: ME }))).toBe(false);
    expect(needsServerMark({ userId: ME, tourDoneAt: null, localDoneFor: ME, endedFor: null })).toBe(true);
  });

  it('(d) the account deleted and made again while the app is open: a new id, a new tour, once', () => {
    // The old token answers unauthenticated: sign out clears the old id's marks. Even if one
    // stayed, it is the old id's.
    expect(shouldAutoStart(at({ userId: 'new', localDoneFor: 'old', endedFor: 'old' }))).toBe(true);
    // Onboarding first: no tour over it.
    expect(shouldAutoStart(at({ userId: 'new', onboarded: false, tourDoneAt: undefined }))).toBe(false);
  });

  it('(e) offline at start: the tour waits for the network, then the server decides', () => {
    expect(shouldAutoStart(at({ tourDoneAt: null, profileFetch: 'paused' }))).toBe(false);
    expect(shouldAutoStart(at({ tourDoneAt: DONE }))).toBe(false);
    expect(shouldAutoStart(at({ tourDoneAt: null }))).toBe(true);
  });
});

describe('shouldEndRun: a tour that started by itself ends when the account finished it elsewhere', () => {
  it('ends when the server says done (another device) or this device does (another tab)', () => {
    expect(shouldEndRun({ mode: 'auto', userId: 'me', tourDoneAt: '2026-12-06T10:00:00Z', localDoneFor: null })).toBe(true);
    expect(shouldEndRun({ mode: 'auto', userId: 'me', tourDoneAt: null, localDoneFor: 'me' })).toBe(true);
  });
  it('goes on while nothing says done, or the mark is another account\'s', () => {
    expect(shouldEndRun({ mode: 'auto', userId: 'me', tourDoneAt: null, localDoneFor: null })).toBe(false);
    expect(shouldEndRun({ mode: 'auto', userId: 'me', tourDoneAt: null, localDoneFor: 'other' })).toBe(false);
    expect(shouldEndRun({ mode: 'auto', userId: 'me', tourDoneAt: undefined, localDoneFor: null })).toBe(false);
  });
  it('never ends a replay: the person asked for it', () => {
    expect(shouldEndRun({ mode: 'replay', userId: 'me', tourDoneAt: '2026-12-06T10:00:00Z', localDoneFor: 'me' })).toBe(false);
  });
});
