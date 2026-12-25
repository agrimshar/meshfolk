import { describe, expect, it } from 'vitest';

import {
  addSeen,
  hintFor,
  hintsLeft,
  HINT_IDS,
  HINTS,
  isTourPath,
  needsServerMark,
  parseSeen,
  replaySteps,
  tourCopy,
  type HintInput,
  type Seen,
} from './steps';

const titles = (steps: readonly { title: string }[]) => steps.map((s) => s.title);
const DONE = '2026-12-06T10:00:00Z';

describe('the parts', () => {
  it('two things on Meet, one on Network, one in Inbox', () => {
    expect(titles(HINTS.meet)).toEqual(['Your code', 'Scan theirs']);
    expect(titles(HINTS.search)).toEqual(['Ask for help']);
    expect(titles(HINTS.request)).toEqual(['Yours to answer']);
  });
  it('each stays on one tab: nothing drags the person around', () => {
    for (const id of HINT_IDS) expect(new Set(HINTS[id].map((s) => s.path)).size).toBe(1);
  });
  it('let the tap through where the target stays on its screen, and take it where it would leave', () => {
    expect(HINT_IDS.flatMap((id) => HINTS[id].map((s) => s.tap))).toEqual(['pass', 'catch', 'catch', 'catch']);
  });
  it('a replay shows what is there: no search and no list before anyone is met', () => {
    expect(titles(replaySteps(true))).toEqual(['Your code', 'Scan theirs', 'Your people', 'Ask for help', 'Chats and requests', "Everyone you've met"]);
    expect(titles(replaySteps(false))).toEqual(['Your code', 'Scan theirs', 'Your people', 'Chats and requests']);
  });
  it('count only where there is something to count', () => {
    expect(tourCopy.count(0, 2)).toBe('1 of 2');
    expect(tourCopy.count(0, 1)).toBeNull();
  });
  it('use none of the banned words, and promise no AI', () => {
    const all = [...replaySteps(true), ...HINT_IDS.flatMap((id) => HINTS[id])];
    const words = all.flatMap((s) => [s.title, s.sentence]).join(' ');
    expect(words).not.toMatch(/verified|trusted|secure|proves|friends|followers|declined|rejected|expired/i);
    expect(words).not.toMatch(/\bAI\b|!/);
  });
});

describe('isTourPath', () => {
  it('is true on the three tab roots only', () => {
    expect(['/meet', '/network', '/inbox'].every(isTourPath)).toBe(true);
    expect(['/meet/scan', '/network/people', '/inbox/past-requests', '/profile', '/chat/x', '/c/abc', '/'].some(isTourPath)).toBe(false);
  });
});

describe('what this device remembers', () => {
  it('reads nothing, the parts, and the old bare id (the whole tour done)', () => {
    expect(parseSeen(null)).toBeNull();
    expect(parseSeen('{"userId":"me","seen":["meet","gone"]}')).toEqual({ userId: 'me', seen: ['meet'] });
    expect(parseSeen('me')).toEqual({ userId: 'me', seen: HINT_IDS });
    expect(parseSeen('{broken')).toBeNull();
    expect(parseSeen('{"seen":[]}')).toBeNull();
  });
  it('adds a part, and forgets another account', () => {
    expect(addSeen({ userId: 'me', seen: ['meet'] }, 'me', ['search'])).toEqual({ userId: 'me', seen: ['meet', 'search'] });
    expect(addSeen({ userId: 'other', seen: ['meet'] }, 'me', ['search'])).toEqual({ userId: 'me', seen: ['search'] });
  });
});

describe('hintsLeft', () => {
  it('all for a new person, none before the profile is known', () => {
    expect(hintsLeft('me', null, null)).toEqual(HINT_IDS);
    expect(hintsLeft('me', undefined, null)).toEqual([]);
    expect(hintsLeft(undefined, null, null)).toEqual([]);
  });
  it('on the device they started on: each part once, also when the server knows it began', () => {
    expect(hintsLeft('me', DONE, { userId: 'me', seen: ['meet'] })).toEqual(['search', 'request']);
    expect(hintsLeft('me', DONE, parseSeen('me'))).toEqual([]);
  });
  it('on any other device: nothing', () => {
    expect(hintsLeft('me', DONE, null)).toEqual([]);
    expect(hintsLeft('me', DONE, { userId: 'other', seen: ['meet'] })).toEqual([]);
  });
});

describe('hintFor', () => {
  const at = (over: Partial<HintInput>): HintInput => ({
    onboarded: true,
    profileFetch: 'idle',
    localRead: true,
    left: HINT_IDS,
    running: false,
    busy: false,
    path: '/meet',
    ...over,
  });
  it('the part of the tab in front of them, and none elsewhere', () => {
    expect(hintFor(at({}))).toBe('meet');
    expect(hintFor(at({ path: '/network' }))).toBe('search');
    expect(hintFor(at({ path: '/inbox' }))).toBe('request');
    for (const path of ['/profile', '/meet/scan', '/c/abc', '/sentence', '/chat/x']) expect(hintFor(at({ path }))).toBeNull();
  });
  it('once', () => {
    expect(hintFor(at({ left: ['search'] }))).toBeNull();
    expect(hintFor(at({ left: ['search'], path: '/network' }))).toBe('search');
  });
  it('waits for the server and for this device: a stored "not seen" may be old', () => {
    expect(hintFor(at({ profileFetch: 'fetching' }))).toBeNull();
    expect(hintFor(at({ profileFetch: 'paused' }))).toBeNull();
    expect(hintFor(at({ localRead: false }))).toBeNull();
    expect(hintFor(at({ onboarded: false }))).toBeNull();
  });
  it('one thing at a time', () => {
    expect(hintFor(at({ busy: true }))).toBeNull();
    expect(hintFor(at({ running: true }))).toBeNull();
  });
});

describe('needsServerMark', () => {
  const here: Seen = { userId: 'me', seen: ['meet'] };
  it('once a part was seen here and the server does not know', () => {
    expect(needsServerMark('me', null, here)).toBe(true);
    expect(needsServerMark('me', DONE, here)).toBe(false);
    expect(needsServerMark('me', null, null)).toBe(false);
    expect(needsServerMark('other', null, here)).toBe(false);
    expect(needsServerMark(undefined, null, here)).toBe(false);
  });
});
