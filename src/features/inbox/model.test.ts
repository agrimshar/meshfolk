import { describe, expect, it } from 'vitest';

import type { InboxRequest } from '@/lib/api.types';

import {
  answerPopupStep,
  chooseSegment,
  compactRow,
  fallbackVouchNote,
  inboxDots,
  initialSegment,
  myRequestRow,
  pastSections,
  sectionRequests,
  topicLine,
  vouchConfirmCopy,
  type PendingAnswer,
  type SegmentInput,
} from './model';

const NOW = new Date('2026-12-05T15:00:00Z');
const agrim = { id: 'a', first_name: 'Agrim', avatar: 0 };
const sam = { id: 's', first_name: 'Sam', avatar: 1 };
const priya = { id: 'p', first_name: 'Priya', avatar: 2 };
const maya = { id: 'm', first_name: 'Maya', avatar: 3 };

const req = (over: Partial<InboxRequest> & Pick<InboxRequest, 'id' | 'role' | 'status'>): InboxRequest => ({
  outcome: null,
  requester: agrim,
  mutual: sam,
  target: null,
  message: 'Hi Sam, I am looking for someone who has raised a seed round.',
  tags: ['fundraising'],
  vouch_note: null,
  asked_at: '2026-12-05T14:58:00Z',
  vouched_at: null,
  conversation_id: null,
  ...over,
});

describe('topicLine', () => {
  it('writes "Fundraising. Today" and falls back to the day alone', () => {
    expect(topicLine(['fundraising'], '2026-12-05T09:00:00Z', NOW)).toBe('Fundraising. Today');
    expect(topicLine([], '2026-12-04T09:00:00Z', NOW)).toBe('Yesterday');
  });
});

describe('sectionRequests', () => {
  const target = req({
    id: 't1',
    role: 'target',
    status: 'needs_answer',
    requester: agrim,
    mutual: sam,
    target: priya,
    vouch_note: 'Agrim is sharp and easy to work with. Worth twenty minutes.',
    asked_at: null,
    vouched_at: '2026-12-05T14:58:00Z',
  });
  const mutualOld = req({
    id: 'm1',
    role: 'mutual',
    status: 'needs_answer',
    requester: maya,
    mutual: agrim,
    asked_at: '2026-12-05T13:00:00Z',
  });
  const mine = req({ id: 'r1', role: 'requester', status: 'waiting', asked_at: '2026-12-05T10:00:00Z' });
  const answered = req({ id: 'm2', role: 'mutual', status: 'waiting', outcome: 'vouched', requester: maya, mutual: agrim });

  it('shows the newest as a full card and the rest as compact rows (frame 30)', () => {
    const s = sectionRequests([mutualOld, target, mine, answered], { now: NOW });
    expect(s.needsAnswer?.card).toMatchObject({
      role: 'target',
      id: 't1',
      title: 'Sam vouches for Agrim',
      sentAgo: '2 min ago',
      note: 'Agrim is sharp and easy to work with. Worth twenty minutes.',
    });
    expect(s.needsAnswer?.rows.map((r) => r.title)).toEqual(['Maya asks for an intro']);
    expect(s.needsAnswer?.rows[0]?.subtitle).toBe('2 hours ago');
    expect(s.mine.map((r) => r.title)).toEqual(['You asked Sam']);
    expect(s.handled.map((r) => r.id)).toEqual(['m2']);
    expect(s.empty).toBe(false);
  });

  it('opens a tapped compact row as the full card', () => {
    const s = sectionRequests([mutualOld, target], { now: NOW, expandedId: 'm1' });
    expect(s.needsAnswer?.card).toMatchObject({ role: 'mutual', title: 'Maya asks for an introduction' });
    expect(s.needsAnswer?.rows.map((r) => r.id)).toEqual(['t1']);
  });

  it('takes a queued Vouch, Pass or Ignore out at once; a queued Accept keeps the card', () => {
    const pending = new Map<string, PendingAnswer>([
      ['m1', 'pass'],
      ['t1', 'accept'],
    ]);
    const s = sectionRequests([mutualOld, target], { now: NOW, pending });
    expect(s.needsAnswer?.card).toMatchObject({ id: 't1', pending: 'accept' });
    expect(s.needsAnswer?.rows).toEqual([]);
    const ignored = sectionRequests([target], { now: NOW, pending: new Map([['t1', 'ignore']]) });
    expect(ignored.needsAnswer).toBeNull();
    expect(ignored.empty).toBe(true);
  });

  it('sorts the target by vouched_at and others by asked_at', () => {
    const newerAsk = req({ id: 'm3', role: 'mutual', status: 'needs_answer', requester: maya, asked_at: '2026-12-05T14:59:00Z' });
    const s = sectionRequests([target, newerAsk], { now: NOW });
    expect(s.needsAnswer?.card.id).toBe('m3');
  });
});

describe('rows', () => {
  it('writes my request row with its pill and chat link (frame 28)', () => {
    const accepted = req({ id: 'r2', role: 'requester', status: 'accepted', conversation_id: 'c1', target: priya });
    expect(myRequestRow(accepted, NOW)).toMatchObject({
      title: 'You asked Sam',
      subtitle: 'Fundraising. Today',
      status: 'accepted',
      href: '/chat/c1',
      accessibilityLabel: 'You asked Sam. Fundraising. Today. Accepted',
    });
    expect(myRequestRow(req({ id: 'r3', role: 'requester', status: 'closed' }), NOW).href).toBeNull();
  });
  it('writes "Dev vouches for Jia" for a target compact row', () => {
    const r = req({
      id: 't2',
      role: 'target',
      status: 'needs_answer',
      requester: { id: 'j', first_name: 'Jia', avatar: 4 },
      mutual: { id: 'd', first_name: 'Dev', avatar: 5 },
      asked_at: null,
      vouched_at: '2026-12-05T14:00:00Z',
    });
    expect(compactRow(r, NOW)).toMatchObject({ title: 'Dev vouches for Jia', subtitle: '1 hour ago', face: 5 });
  });
});

describe('dots and the first segment', () => {
  it('lights Requests for a request that needs me, Chats for an unread unmuted chat', () => {
    const needs = req({ id: 'x', role: 'mutual', status: 'needs_answer' });
    expect(inboxDots([needs], [])).toEqual({ requests: true, chats: false, any: true });
    expect(inboxDots([needs], [], new Map([['x', 'vouch']])).requests).toBe(false);
    expect(inboxDots([], [{ unread: true, muted: true }]).chats).toBe(false);
    expect(inboxDots([], [{ unread: true, muted: false }])).toEqual({ requests: false, chats: true, any: true });
  });
  it('opens on Requests only when something needs an answer, unless a link says otherwise', () => {
    expect(initialSegment(true)).toBe('requests');
    expect(initialSegment(false)).toBe('chats');
    expect(initialSegment(false, 'requests')).toBe('requests');
  });
});

describe('the segment follows current data (chooseSegment)', () => {
  const base: SegmentInput = { visit: 1, link: null, needsAnswer: false, failed: false, fresh: false };
  const at = (over: Partial<SegmentInput>): SegmentInput => ({ ...base, ...over });

  it('chooses from the data when Inbox gains focus, and waits while there is none', () => {
    expect(chooseSegment(null, at({ needsAnswer: null }))).toEqual({ visit: 1, segment: null, by: 'cache' });
    expect(chooseSegment(null, at({ needsAnswer: true }))).toEqual({ visit: 1, segment: 'requests', by: 'cache' });
    expect(chooseSegment(null, at({ needsAnswer: false, fresh: true }))).toEqual({ visit: 1, segment: 'chats', by: 'fresh' });
    // A failed first load opens Requests, which shows the error and "Try again".
    expect(chooseSegment(null, at({ needsAnswer: null, failed: true }))?.segment).toBe('requests');
  });

  it('chooses once more when the visit\'s own fetch comes back, then holds', () => {
    // A fresh app load: the cache says nothing needs me, the fetch says a request arrived.
    const cached = chooseSegment(null, at({ needsAnswer: false }));
    expect(cached?.segment).toBe('chats');
    const fresh = chooseSegment(cached, at({ needsAnswer: true, fresh: true }));
    expect(fresh).toEqual({ visit: 1, segment: 'requests', by: 'fresh' });
    // After that, new data in the same visit never moves me.
    expect(chooseSegment(fresh, at({ needsAnswer: false, fresh: true }))).toBe(fresh);
  });

  it('never moves me on new data from the cache in the same visit', () => {
    const cached = chooseSegment(null, at({ needsAnswer: false }));
    expect(chooseSegment(cached, at({ needsAnswer: true }))).toBe(cached);
  });

  it('chooses again on every new visit, so an old press or link does not stick', () => {
    const pressed = { visit: 1, segment: 'requests', by: 'press' } as const;
    expect(chooseSegment(pressed, at({ needsAnswer: false, fresh: true }))).toBe(pressed);
    expect(chooseSegment(pressed, at({ visit: 2, needsAnswer: false }))?.segment).toBe('chats');
    const linked = chooseSegment(null, at({ link: 'requests', needsAnswer: false }));
    expect(linked).toEqual({ visit: 1, segment: 'requests', by: 'link' });
    expect(chooseSegment(linked, at({ needsAnswer: false, fresh: true }))).toBe(linked);
    expect(chooseSegment(linked, at({ visit: 2, needsAnswer: false }))?.segment).toBe('chats');
  });

  it('a press wins over the fresh data of the same visit', () => {
    const pressed = { visit: 1, segment: 'chats', by: 'press' } as const;
    expect(chooseSegment(pressed, at({ needsAnswer: true, fresh: true }))).toBe(pressed);
  });

  it('a link wins over the data and over an earlier press', () => {
    const pressed = { visit: 1, segment: 'chats', by: 'press' } as const;
    expect(chooseSegment(pressed, at({ link: 'requests' }))).toEqual({ visit: 1, segment: 'requests', by: 'link' });
    expect(chooseSegment(null, at({ link: 'chats', needsAnswer: true }))?.segment).toBe('chats');
  });

  it('a failed load that shows Requests is chosen again when the visit\'s fetch works', () => {
    const failed = chooseSegment(null, at({ needsAnswer: null, failed: true }));
    expect(chooseSegment(failed, at({ needsAnswer: false }))).toBe(failed);
    expect(chooseSegment(failed, at({ needsAnswer: false, fresh: true }))?.segment).toBe('chats');
  });
});

describe('an answer popup whose request goes away (answerPopupStep)', () => {
  it('stays while the request still needs my answer, or before the Inbox loaded', () => {
    expect(answerPopupStep({ loaded: false, status: null, answeredHere: false })).toBe('stay');
    expect(answerPopupStep({ loaded: true, status: 'needs_answer', answeredHere: false })).toBe('stay');
    // Answered offline: the request still needs an answer on the server until it is sent.
    expect(answerPopupStep({ loaded: true, status: 'needs_answer', answeredHere: true })).toBe('stay');
  });
  it('says "This request has closed." only when it went away without my answer here', () => {
    expect(answerPopupStep({ loaded: true, status: 'closed', answeredHere: false })).toBe('closeAndTell');
    expect(answerPopupStep({ loaded: true, status: null, answeredHere: false })).toBe('closeAndTell');
    expect(answerPopupStep({ loaded: true, status: 'waiting', answeredHere: false })).toBe('closeAndTell');
  });
  it('closes quietly after my own Vouch, Pass or Ignore, whatever comes back', () => {
    for (const status of ['waiting', 'closed', 'accepted', null] as const) {
      expect(answerPopupStep({ loaded: true, status, answeredHere: true })).toBe('close');
    }
  });
});

describe('pastSections (frame 46)', () => {
  it('groups by month, newest first, once each, with the frame words', () => {
    const vouched = req({
      id: 'p1',
      role: 'mutual',
      status: 'accepted',
      outcome: 'vouched',
      requester: { id: 'l', first_name: 'Leo', avatar: 6 },
      mutual: agrim,
      target: priya,
      asked_at: '2026-10-30T10:00:00Z',
    });
    const passed = req({
      id: 'p2',
      role: 'mutual',
      status: 'closed',
      outcome: 'passed',
      requester: maya,
      mutual: agrim,
      asked_at: '2026-10-21T10:00:00Z',
    });
    const asked = req({ id: 'p3', role: 'requester', status: 'closed', asked_at: '2026-11-20T10:00:00Z' });
    const ignored = req({
      id: 'p4',
      role: 'target',
      status: 'closed',
      outcome: 'ignored',
      requester: { id: 'j', first_name: 'Jia', avatar: 4 },
      mutual: { id: 'd', first_name: 'Dev', avatar: 5 },
      asked_at: null,
      vouched_at: '2026-12-01T10:00:00Z',
    });
    const sections = pastSections([vouched, passed, asked], [asked, ignored], NOW);
    expect(sections.map((s) => s.label)).toEqual(['December', 'November', 'October']);
    expect(sections[0]?.rows[0]).toMatchObject({ title: 'Dev vouched for Jia', subtitle: 'You ignored. Dec 1' });
    expect(sections[1]?.rows).toHaveLength(1);
    expect(sections[1]?.rows[0]).toMatchObject({ title: 'You asked Sam', subtitle: 'Fundraising. Nov 20' });
    expect(sections[2]?.rows.map((r) => [r.title, r.subtitle])).toEqual([
      ['You vouched for Leo', 'To Priya. Oct 30'],
      ['Maya asked for an intro', 'You passed. Oct 21'],
    ]);
  });
});

describe('vouch words (frame 23)', () => {
  it('names both people', () => {
    expect(vouchConfirmCopy('Agrim', 'Priya')).toMatchObject({
      title: 'Vouch for Agrim to Priya?',
      body: 'Priya will see your name, the ask and your note. This cannot be undone.',
      fieldLabel: 'Your note to Priya, drafted for you. Edit or clear it.',
      confirm: 'Vouch for Agrim',
      cancel: 'Not yet',
    });
    expect(fallbackVouchNote('Agrim', 'Priya')).toBe('Priya, meet Agrim. We met in person, and I think you two should talk.');
  });
});
