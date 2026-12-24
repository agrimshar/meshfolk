import { describe, expect, it } from 'vitest';

import {
  answerPopupStep,
  askPreview,
  cardPeople,
  cardVM,
  chooseSegment,
  compactRow,
  deadlines,
  helpCopy,
  inboxDots,
  initialSegment,
  introducedRow,
  newestFirst,
  notNowConfirmCopy,
  passConfirmCopy,
  requestPopupVM,
  requestTime,
  sectionRequests,
  startVisit,
  type PendingAnswer,
  type SegmentInput,
} from './model';
import { agrim, dev, maya, NOW, priya, req } from './testRequests';

const pending = (kind: PendingAnswer['kind'], people: PendingAnswer['people'] = []): PendingAnswer => ({ kind, people });

describe('askPreview (fixes F25)', () => {
  it('takes the first line and drops the drafted greeting to the mutual and its lead-in', () => {
    expect(askPreview('Hi Sam, I am looking for someone who has raised a seed round.', 'Sam')).toBe(
      'Someone who has raised a seed round.',
    );
    // The AI-off draft from search (network fallbackIntroDraft), now and before.
    expect(
      askPreview('Hi Sam, I am looking for someone who knows fundraising. Would you introduce me to someone you know?', 'Sam'),
    ).toBe('Someone who knows fundraising.');
    expect(
      askPreview('Hi Sam, I am looking for someone who knows fundraising. Could you help, or do you know someone who can?', 'Sam'),
    ).toBe('Someone who knows fundraising.');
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
      'I need a lawyer.',
    );
  });
  it('starts with a capital, also when it was spoken', () => {
    expect(askPreview('someone who knows fundraising', 'Sam')).toBe('Someone who knows fundraising');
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
  const toMeet = req({
    id: 't1',
    role: 'target',
    status: 'needs_answer',
    target: priya,
    vouch_note: 'Agrim is sharp and easy to work with. Worth twenty minutes.',
    asked_at: null,
    vouched_at: '2026-12-05T14:58:00Z',
    answer_by: '2026-12-12T14:58:00Z',
  });
  const toHelp = req({
    id: 'm1',
    role: 'mutual',
    status: 'needs_answer',
    requester: maya,
    mutual: agrim,
    asked_at: '2026-12-05T13:00:00Z',
    answer_by: '2026-12-09T13:00:00Z',
  });
  const introduced = req({
    id: 'm2',
    role: 'mutual',
    status: 'waiting',
    outcome: 'vouched',
    requester: maya,
    mutual: agrim,
    can_add: true,
    targets: [{ person: priya, status: 'waiting', note: 'n', conversation_id: null }],
  });
  const mine = req({ id: 'r1', role: 'requester', status: 'waiting' });

  it('opens the first (the server sends what closes first, first) as a card and folds the rest into rows', () => {
    const s = sectionRequests([toMeet, toHelp, mine, introduced], { now: NOW });
    expect(s.needsAnswer?.card).toMatchObject({
      role: 'target',
      id: 't1',
      title: 'Sam wants you to meet Agrim',
      answerBy: 'Answer by next Saturday',
      note: 'Agrim is sharp and easy to work with. Worth twenty minutes.',
      mutual: { firstName: 'Sam' },
      requester: { firstName: 'Agrim' },
    });
    expect(s.needsAnswer?.rows).toMatchObject([{ title: 'Maya asks you', line: 'Answer by Wednesday' }]);
    expect(s.asked.map((r) => r.id)).toEqual(['r1']);
    expect(s.introduced.map((r) => r.id)).toEqual(['m2']);
    expect(s.handled).toEqual([]);
    expect(s.empty).toBe(false);
  });

  it('opens a tapped row as the card', () => {
    const s = sectionRequests([toMeet, toHelp], { now: NOW, expandedId: 'm1' });
    expect(s.needsAnswer?.card).toMatchObject({ role: 'mutual', title: 'Maya asks you' });
    expect(s.needsAnswer?.rows.map((r) => r.id)).toEqual(['t1']);
  });

  it('a queued pass or "Not now" takes the card away at once', () => {
    const s = sectionRequests([toMeet, toHelp], { now: NOW, pending: new Map([['m1', pending('pass')], ['t1', pending('ignore')]]) });
    expect(s.needsAnswer).toBeNull();
    expect(s.empty).toBe(true);
  });

  it('a queued introduction moves the ask under "You introduced", with the people picked', () => {
    const queue = new Map([['m1', pending('vouch', [{ id: 'd', firstName: 'Dev', face: 5 }])]]);
    const offline = sectionRequests([toHelp], { now: NOW, pending: queue, online: false });
    expect(offline.needsAnswer).toBeNull();
    expect(offline.introduced[0]).toMatchObject({ title: 'Maya and Dev', faces: [3, 5], line: "Sends when you're back online", canAdd: false });
    expect(sectionRequests([toHelp], { now: NOW, pending: queue }).introduced[0]?.line).toBe('Waiting for Dev');
  });

  it('a yes or "I can help" keeps the card until it is sent: a line offline, a spinner online', () => {
    const yes = new Map([['t1', pending('accept')]]);
    expect(sectionRequests([toMeet], { now: NOW, pending: yes, online: false }).needsAnswer?.card).toMatchObject({
      sending: null,
      queued: "You said yes. It sends when you're back online.",
    });
    expect(sectionRequests([toMeet], { now: NOW, pending: yes }).needsAnswer?.card).toMatchObject({ sending: 'accept', queued: null });
    expect(sectionRequests([toHelp], { now: NOW, pending: new Map([['m1', pending('help')]]) }).needsAnswer?.card.sending).toBe('help');
  });

  it("keeps the server's order and never sorts again", () => {
    const rows = [
      req({ id: 'w2', role: 'requester', status: 'waiting', asked_at: '2026-12-05T14:50:00Z' }),
      req({ id: 'w1', role: 'requester', status: 'waiting', asked_at: '2026-12-05T14:55:00Z' }),
      req({ id: 'a1', role: 'requester', status: 'accepted' }),
      req({ id: 'c1', role: 'requester', status: 'closed' }),
    ];
    expect(sectionRequests(rows, { now: NOW }).asked.map((r) => r.id)).toEqual(['w2', 'w1', 'a1', 'c1']);
  });

  it('what I answered and is over goes to Past requests, never a group of its own', () => {
    const over = req({ id: 'm3', role: 'mutual', status: 'closed', outcome: 'passed' });
    expect(sectionRequests([over], { now: NOW })).toMatchObject({ handled: [{ id: 'm3' }], empty: true });
  });

  it('knows the times after which the list reads differently', () => {
    expect(deadlines([toHelp, req({ id: 'c', role: 'requester', status: 'closed' })])).toEqual([toHelp.answer_by, toHelp.closes_at]);
  });
});

describe('my own ask', () => {
  const row = (over: Parameters<typeof req>[0]) => sectionRequests([req(over)], { now: NOW }).asked[0];

  it('waits, with the day it closes', () => {
    expect(row({ id: 'r', role: 'requester', status: 'waiting' })).toEqual({
      id: 'r',
      face: 1,
      title: 'Sam',
      ask: 'Someone who has raised a seed round.',
      status: 'waiting',
      line: 'Waiting. Closes next Saturday.',
      accessibilityLabel: 'You asked Sam. Someone who has raised a seed round. Waiting. Closes next Saturday.',
      href: null,
    });
  });

  it('reads the same however it ended without a yes', () => {
    const closed = row({ id: 'r', role: 'requester', status: 'closed' });
    expect(closed).toMatchObject({ title: 'Sam', line: 'Closed', href: null });
    // The server never says why; if it ever did, nothing here would show it.
    for (const outcome of ['passed', 'ignored', 'vouched'] as const) {
      expect(row({ id: 'r', role: 'requester', status: 'closed', outcome })).toEqual(closed);
    }
  });

  it('thanks the right person for a yes, and leads to the chat', () => {
    const met = row({ id: 'r', role: 'requester', status: 'accepted', target: priya, conversation_id: 'c1' });
    expect(met).toMatchObject({ title: 'Sam introduced you to Priya', face: 2, line: null, href: '/chat/c1' });
    const helped = row({ id: 'r', role: 'requester', status: 'accepted', helped: true, conversation_id: 'c2' });
    expect(helped).toMatchObject({ title: 'Sam can help', face: 1, href: '/chat/c2' });
  });

  it('opened: the full words, and whom it went to', () => {
    expect(requestPopupVM(req({ id: 'r', role: 'requester', status: 'waiting' }), NOW)).toMatchObject({
      title: 'You asked Sam',
      ask: 'Hi Sam, I am looking for someone who has raised a seed round.',
      status: 'waiting',
      target: null,
    });
  });
});

describe('an introduction I made', () => {
  const base = req({
    id: 'v',
    role: 'mutual',
    status: 'waiting',
    outcome: 'vouched',
    can_add: true,
    targets: [
      { person: priya, status: 'closed', note: 'n1', conversation_id: null },
      { person: dev, status: 'waiting', note: 'n2', conversation_id: null },
    ],
  });

  it('names who can still say yes', () => {
    expect(introducedRow(base, [], true)).toMatchObject({ title: 'Agrim to Priya and Dev', faces: [0, 5], line: 'Waiting for Dev', canAdd: true });
  });

  it('stays after a yes while somebody else can still say yes, and is over after the last answer', () => {
    const [first, second] = base.targets ?? [];
    const yes = { ...base, status: 'accepted' as const, targets: [{ ...first!, status: 'accepted' as const }, second!] };
    const s = sectionRequests([yes], { now: NOW });
    expect(s.introduced[0]).toMatchObject({ id: 'v', line: 'Priya said yes. Waiting for Dev.' });
    expect(s.handled).toEqual([]);
    const over = { ...yes, targets: [yes.targets[0]!, { ...second!, status: 'closed' as const }] };
    expect(sectionRequests([over], { now: NOW })).toMatchObject({ introduced: [], handled: [{ id: 'v' }] });
  });

  it('counts a person just added once, also when the server has them already', () => {
    const more = [{ id: 'd', firstName: 'Dev', face: 5 }, { id: 'm', firstName: 'Maya', face: 3 }];
    expect(introducedRow(base, more, true)).toMatchObject({ title: 'Agrim to Priya, Dev and Maya', line: 'Waiting for Dev and Maya', canAdd: false });
  });
});

describe('rows and times', () => {
  it('folds an introduction to me into a row with the face of who sends it', () => {
    const r = req({ id: 't2', role: 'target', status: 'needs_answer', requester: maya, mutual: dev, answer_by: '2026-12-06T09:00:00Z' });
    expect(compactRow(r, NOW)).toMatchObject({ title: 'Dev wants you to meet Maya', line: 'Answer by tomorrow', face: 5 });
  });

  it('orders by time as a number, keeping the given order for ties', () => {
    // Same instant written two ways: a string sort would put "...00.5Z" first.
    const at = (id: string, asked_at: string) => req({ id, role: 'requester', status: 'closed', asked_at });
    const [a, b, c] = [at('a', '2026-11-20T10:00:00Z'), at('b', '2026-11-20T10:00:00.000Z'), at('c', '2026-11-20T10:00:00.5Z')];
    expect(newestFirst([a, b, c]).map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(newestFirst([b, a]).map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('dates a request by the time it shows: asked, or introduced to me', () => {
    const [asked, met] = ['2026-11-20T10:00:00Z', '2026-11-21T09:00:00Z'];
    expect(requestTime({ role: 'requester', asked_at: asked, vouched_at: met })).toBe(asked);
    expect(requestTime({ role: 'mutual', asked_at: asked, vouched_at: met })).toBe(asked);
    expect(requestTime({ role: 'target', asked_at: asked, vouched_at: met })).toBe(met);
    expect(requestTime({ role: 'target', asked_at: asked, vouched_at: null })).toBe(asked);
    expect(requestTime({ role: 'requester', asked_at: null, vouched_at: null })).toBe('1970-01-01T00:00:00.000Z');
  });
});

describe('dots and the first segment', () => {
  it('lights Requests for a request that needs me, Chats for an unread unmuted chat', () => {
    const needs = req({ id: 'x', role: 'mutual', status: 'needs_answer' });
    expect(inboxDots([needs], [])).toEqual({ requests: true, chats: false, any: true });
    expect(inboxDots([needs], [], new Map([['x', pending('vouch')]])).requests).toBe(false);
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

  it('back from a screen over Inbox shows what was left, and from another tab chooses again', () => {
    const left = { visit: 1, segment: 'requests', by: 'fresh' } as const;
    // Picked somebody for the last ask that needed me: "You introduced" is what I came back for.
    const back = startVisit(left, 2, true);
    expect(chooseSegment(back, at({ visit: 2, needsAnswer: false, fresh: true }))).toMatchObject({ visit: 2, segment: 'requests' });
    expect(chooseSegment(startVisit(left, 2, false), at({ visit: 2, needsAnswer: false }))?.segment).toBe('chats');
    expect(startVisit(null, 1, true)).toBeNull();
    // A link still wins.
    expect(chooseSegment(back, at({ visit: 2, link: 'chats' }))?.segment).toBe('chats');
  });
});

describe('an open answer whose request goes away (answerPopupStep)', () => {
  it('stays while it can be answered, and until a list was read', () => {
    expect(answerPopupStep({ loaded: false, open: false, answeredHere: false })).toBe('stay');
    expect(answerPopupStep({ loaded: true, open: true, answeredHere: false })).toBe('stay');
    // Answered offline: the request still waits on the server until it is sent.
    expect(answerPopupStep({ loaded: true, open: true, answeredHere: true })).toBe('stay');
  });
  it('says "This request has closed." only when it went away without my answer here', () => {
    expect(answerPopupStep({ loaded: true, open: false, answeredHere: false })).toBe('closeAndTell');
    expect(answerPopupStep({ loaded: true, open: false, answeredHere: true })).toBe('close');
  });
});

describe('the words of a no and of a yes', () => {
  it('says that nobody is told, when it closes, and that it stays', () => {
    expect(passConfirmCopy('Agrim', '2026-12-10T10:00:00Z', NOW)).toMatchObject({
      title: 'Pass this time?',
      body: "Nobody is told. For Agrim it simply closes on Thursday. You can't change this later.",
      confirm: 'Pass',
      cancel: 'Go back',
    });
    expect(notNowConfirmCopy('Agrim', 'Sam', '2026-12-06T10:00:00Z', NOW)).toMatchObject({
      title: 'Say not now to meeting Agrim?',
      body: "Nobody is told. For Agrim and Sam it simply closes tomorrow. You can't change this later.",
      confirm: 'Not now',
      cancel: 'Go back',
    });
  });
  it('says what "I can help" does', () => {
    expect(helpCopy('Agrim')).toMatchObject({ title: 'Help Agrim yourself?', body: 'Your chat with Agrim opens, with the question at the top.' });
  });
});

describe('cardPeople: whose words a card shows', () => {
  it('an ask: the one who asks, whom I know', () => {
    const [only, ...rest] = cardPeople(cardVM(req({ id: 'm1', role: 'mutual', status: 'needs_answer', requester: maya }), undefined, NOW));
    expect(only).toMatchObject({ id: maya.id, firstName: 'Maya' });
    expect(only.block).toBeUndefined();
    expect(rest).toEqual([]);
  });
  it('someone to meet: the stranger first, then whoever introduces them', () => {
    const people = cardPeople(cardVM(req({ id: 't1', role: 'target', status: 'needs_answer', requester: maya, mutual: dev }), undefined, NOW));
    expect(people.map((p) => p.firstName)).toEqual(['Maya', 'Dev']);
    // Maya was never in my network, so blocking her cannot say that she leaves it.
    expect(people[0].block?.sub).toBe("This closes, and Maya can't reach you.");
    expect(people[0].block?.body).not.toContain('leaves your network');
    expect(people[1].block).toBeUndefined();
  });
});
