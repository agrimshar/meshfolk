import { describe, expect, it } from 'vitest';

import type { InboxRequest } from '@/lib/api.types';

import {
  answerPopupStep,
  askPreview,
  chooseSegment,
  compactRow,
  fallbackVouchNote,
  inboxDots,
  initialSegment,
  myRequestRow,
  newestFirst,
  pastRow,
  pastSections,
  requestPopupCopy,
  requestPopupVM,
  requestTime,
  sectionRequests,
  targetsLine,
  togglePick,
  vouchButtonLabel,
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
  targets: null,
  ...over,
});

const dev = { id: 'd', first_name: 'Dev', avatar: 5 };

describe('askPreview (fixes F25)', () => {
  it('takes the first line and drops the drafted greeting to the mutual and its lead-in', () => {
    expect(askPreview('Hi Sam, I am looking for someone who has raised a seed round.', 'Sam')).toBe(
      'Someone who has raised a seed round.',
    );
    // The AI-off draft from search (network fallbackIntroDraft): the handoff's example.
    expect(
      askPreview('Hi Sam, I am looking for someone who knows fundraising. Would you introduce me to someone you know?', 'Sam'),
    ).toBe('Someone who knows fundraising. Would you introduce me to someone you know?');
    // The AI's usual opening.
    expect(askPreview('Hi Sam, could you introduce me to an angel investor? Fundraising advice welcome too.', 'Sam')).toBe(
      'An angel investor? Fundraising advice welcome too.',
    );
    expect(askPreview("Hey Sam, I'm looking for a lawyer", 'Sam')).toBe('A lawyer');
    expect(askPreview('Would you please connect me with a designer?', 'Sam')).toBe('A designer?');
    expect(askPreview('hey sam! could you help?\nSecond line', 'Sam')).toBe('Could you help?');
    expect(askPreview('Sam, a quick one: who knows ML hiring?', 'Sam')).toBe('A quick one: who knows ML hiring?');
    expect(askPreview('\n\nSomeone who knows fundraising\nThanks', 'Sam')).toBe('Someone who knows fundraising');
    // The AI-off draft of a profile ask (network fallbackIntroDraft) leads with the ask.
    expect(askPreview('Hi Sam, I need a lawyer. Would you introduce me to someone who can help?', 'Sam')).toBe(
      'I need a lawyer. Would you introduce me to someone who can help?',
    );
  });
  it('keeps a line that does not greet the mutual, and a bare greeting', () => {
    expect(askPreview('Hi Samantha, hello', 'Sam')).toBe('Hi Samantha, hello');
    // Only a greeting to the mutual (here Agrim) is taken off.
    expect(askPreview('Hi Sam, I am looking for someone who has raised a seed round.', 'Agrim')).toBe(
      'Hi Sam, I am looking for someone who has raised a seed round.',
    );
    expect(askPreview('Hi Sam, ', 'Sam')).toBe('Hi Sam,');
    expect(askPreview('Hi Jo.Ann, who knows law?', 'Jo.Ann')).toBe('Who knows law?');
    expect(askPreview('', 'Sam')).toBe('');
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

  it('shows the first (the server sends the newest first) as a full card and the rest as compact rows (frame 30)', () => {
    const s = sectionRequests([target, mutualOld, mine, answered], { now: NOW });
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
    const s = sectionRequests([target, mutualOld], { now: NOW, expandedId: 'm1' });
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

  it("keeps the server's order and never sorts again (fixes F27)", () => {
    const newerAsk = req({ id: 'm3', role: 'mutual', status: 'needs_answer', requester: maya, asked_at: '2026-12-05T14:59:00Z' });
    const s = sectionRequests([target, newerAsk], { now: NOW });
    expect(s.needsAnswer?.card.id).toBe('t1');
    // get_inbox: Waiting, then Accepted, then Closed, newest activity first in each.
    const rows = [
      req({ id: 'w2', role: 'requester', status: 'waiting', asked_at: '2026-12-05T14:50:00Z' }),
      req({ id: 'w1', role: 'requester', status: 'waiting', asked_at: '2026-12-05T14:55:00Z' }),
      req({ id: 'a1', role: 'requester', status: 'accepted', asked_at: '2026-12-05T14:59:00Z' }),
      req({ id: 'c1', role: 'requester', status: 'closed', asked_at: '2026-12-05T14:58:00Z' }),
    ];
    expect(sectionRequests(rows, { now: NOW }).mine.map((r) => r.id)).toEqual(['w2', 'w1', 'a1', 'c1']);
  });
});

describe('rows', () => {
  it('writes my request row: the ask, the time caption, the pill and the chat link (fixes F25)', () => {
    const accepted = req({ id: 'r2', role: 'requester', status: 'accepted', conversation_id: 'c1', target: priya });
    expect(myRequestRow(accepted, NOW)).toMatchObject({
      title: 'You asked Sam',
      subtitle: 'Someone who has raised a seed round.',
      status: 'accepted',
      time: '2:58',
      href: '/chat/c1',
      accessibilityLabel: 'You asked Sam. Someone who has raised a seed round. Accepted. 2:58 PM',
    });
    const old = req({ id: 'r3', role: 'requester', status: 'closed', asked_at: '2026-12-01T09:41:00Z' });
    expect(myRequestRow(old, NOW)).toMatchObject({ time: 'Tue', href: null });
    expect(myRequestRow(old, NOW).accessibilityLabel).toMatch(/\. Closed\. Tuesday$/);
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

describe('pastSections (frame 46, fixes F25 to F27)', () => {
  it('groups by month, newest first, once each, with the time in the caption', () => {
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
    expect(sections.map((s) => s.label)).toEqual(['December', 'November 2026', 'October 2026']);
    expect(sections[0]?.rows[0]).toMatchObject({ title: 'Dev vouched for Jia', subtitle: 'You ignored', time: 'Tue' });
    expect(sections[1]?.rows).toHaveLength(1);
    expect(sections[1]?.rows[0]).toMatchObject({
      title: 'You asked Sam',
      subtitle: 'Someone who has raised a seed round.',
      time: 'Nov 20',
      mine: true,
    });
    expect(sections[2]?.rows.map((r) => [r.title, r.subtitle, r.time])).toEqual([
      // Frame 46: "You vouched for Leo" over "To Priya".
      ['You vouched for Leo', 'To Priya', 'Oct 30'],
      ['Maya asked for an intro', 'You passed', 'Oct 21'],
    ]);
  });

  it('labels a month of another year with its year', () => {
    const lastYear = req({ id: 'y', role: 'requester', status: 'closed', asked_at: '2025-11-20T10:00:00Z' });
    expect(pastSections([lastYear], [], NOW)[0]).toMatchObject({ label: 'November 2025' });
    expect(pastSections([lastYear], [], NOW)[0]?.rows[0]?.time).toBe('Nov 20, 2025');
  });

  it('orders the merge by time as a number, keeping the given order for ties', () => {
    // Same instant written two ways: a string sort would put "...00.5Z" first.
    const a = req({ id: 'a', role: 'requester', status: 'closed', asked_at: '2026-11-20T10:00:00Z' });
    const b = req({ id: 'b', role: 'requester', status: 'closed', asked_at: '2026-11-20T10:00:00.000Z' });
    const c = req({ id: 'c', role: 'requester', status: 'closed', asked_at: '2026-11-20T10:00:00.5Z' });
    expect(newestFirst([a, b, c]).map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(newestFirst([b, a]).map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('dates a row by the time it shows: asked, or vouched for a target', () => {
    const asked = '2026-11-20T10:00:00Z';
    const vouched = '2026-11-21T09:00:00Z';
    expect(requestTime({ role: 'requester', asked_at: asked, vouched_at: vouched })).toBe(asked);
    expect(requestTime({ role: 'mutual', asked_at: asked, vouched_at: vouched })).toBe(asked);
    expect(requestTime({ role: 'target', asked_at: asked, vouched_at: vouched })).toBe(vouched);
    expect(requestTime({ role: 'target', asked_at: asked, vouched_at: null })).toBe(asked);
    expect(requestTime({ role: 'requester', asked_at: null, vouched_at: null })).toBe('1970-01-01T00:00:00.000Z');
  });

  it('writes the mutual row with every person vouched to and their own status (fixes F26)', () => {
    const vouched = req({
      id: 'v',
      role: 'mutual',
      status: 'accepted',
      outcome: 'vouched',
      requester: agrim,
      mutual: sam,
      target: priya,
      conversation_id: 'c9',
      targets: [
        { person: priya, status: 'accepted', note: 'n1', conversation_id: 'c9' },
        { person: dev, status: 'waiting', note: 'n2', conversation_id: null },
      ],
    });
    expect(pastRow(vouched, NOW)).toMatchObject({
      title: 'You vouched for Agrim',
      subtitle: 'Priya: Accepted. Dev: Waiting.',
      subtitleWraps: true,
      status: 'accepted',
      href: '/chat/c9',
      mine: false,
    });
    const one = { ...vouched, targets: [{ person: priya, status: 'closed' as const, note: 'n1', conversation_id: null }] };
    expect(pastRow(one, NOW)).toMatchObject({ title: 'You vouched for Agrim', subtitle: 'To Priya', subtitleWraps: false });
    // An older row with no list of targets: the one target from the request.
    expect(pastRow({ ...vouched, targets: [] }, NOW)).toMatchObject({ title: 'You vouched for Agrim', subtitle: 'To Priya' });
    expect(targetsLine([])).toBe('');
  });
});

describe('the request popup (fixes F25)', () => {
  it('cancels only my own Waiting request', () => {
    expect(requestPopupVM(req({ id: 'r', role: 'requester', status: 'waiting' }))).toEqual({
      title: 'You asked Sam',
      mutual: { firstName: 'Sam', face: 1 },
      ask: 'Hi Sam, I am looking for someone who has raised a seed round.',
      status: 'waiting',
      canCancel: true,
    });
    expect(requestPopupVM(req({ id: 'r', role: 'requester', status: 'accepted' })).canCancel).toBe(false);
    expect(requestPopupVM(req({ id: 'r', role: 'requester', status: 'closed' })).canCancel).toBe(false);
    expect(requestPopupVM(req({ id: 'r', role: 'mutual', status: 'waiting' })).canCancel).toBe(false);
  });
  it('says the handoff lines word for word', () => {
    expect(requestPopupCopy('Agrim')).toEqual({
      cancel: 'Cancel request',
      close: 'Close',
      confirmTitle: 'Cancel this request?',
      confirmBody: 'Agrim will only see that it closed.',
      confirm: 'Cancel request',
      keep: 'Keep it',
    });
  });
});

describe('vouch words (frame 23, fixes F26)', () => {
  it('names both people', () => {
    const copy = vouchConfirmCopy('Agrim', ['Priya']);
    expect(copy).toMatchObject({
      title: 'Vouch for Agrim to Priya?',
      body: 'Priya will see your name, the ask and your note. This cannot be undone.',
      confirm: 'Vouch for Agrim',
      cancel: 'Not yet',
    });
    expect(copy.fieldLabel('Priya')).toBe('Your note to Priya, drafted for you. Edit or clear it.');
    expect(fallbackVouchNote('Agrim', 'Priya')).toBe('Priya, meet Agrim. We met in person, and I think you two should talk.');
  });
  it('names everyone picked, and says they do not see each other', () => {
    expect(vouchConfirmCopy('Agrim', ['Priya', 'Dev', 'Leo'])).toMatchObject({
      title: 'Vouch for Agrim to Priya, Dev and Leo?',
      body: 'Priya, Dev and Leo will each see your name, the ask and your note to them, but not each other. This cannot be undone.',
      confirm: 'Vouch for Agrim',
    });
  });
  it('counts the picks on the card button', () => {
    expect(vouchButtonLabel('Agrim', 0)).toBe('Vouch for Agrim');
    expect(vouchButtonLabel('Agrim', 1)).toBe('Vouch for Agrim');
    expect(vouchButtonLabel('Agrim', 2)).toBe('Vouch for Agrim (2)');
    expect(vouchButtonLabel('Agrim', 3)).toBe('Vouch for Agrim (3)');
  });
  it('picks up to 3 in order, unpicks, and refuses a 4th', () => {
    expect(togglePick([], 'p')).toEqual({ picked: ['p'], full: false });
    expect(togglePick(['p', 'd'], 'p')).toEqual({ picked: ['d'], full: false });
    expect(togglePick(['p', 'd', 'l'], 'x')).toEqual({ picked: ['p', 'd', 'l'], full: true });
    expect(togglePick(['p', 'd', 'l'], 'd')).toEqual({ picked: ['p', 'l'], full: false });
  });
});
