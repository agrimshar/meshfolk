import { describe, expect, it } from 'vitest';

import { applyAnswer } from './applyAnswer';
import { sectionRequests } from './model';
import { dev, NOW, priya, req } from './testRequests';

const ask = req({ id: 'm', role: 'mutual', status: 'needs_answer', answer_by: '2026-12-09T10:00:00Z' });
const toMe = req({ id: 't', role: 'target', status: 'needs_answer', vouch_note: 'n' });
const vm = (p: typeof priya) => ({ id: p.id, firstName: p.first_name, face: p.avatar });
const introduce = (...people: (typeof priya)[]) => ({
  kind: 'introduce' as const,
  people: people.map(vm),
  notes: new Map(people.map((p) => [p.id, 'n'])),
  at: '2026-12-05T15:00:00Z',
});

describe('my answer in the list, before a fresh list comes', () => {
  it('an introduction waits under "You introduced", with room for more until three', () => {
    const once = applyAnswer([ask], 'm', introduce(priya));
    expect(once[0]).toMatchObject({ status: 'waiting', outcome: 'vouched', can_add: true, targets: [{ person: priya, status: 'waiting' }] });
    expect(sectionRequests(once, { now: NOW })).toMatchObject({ needsAnswer: null, introduced: [{ line: 'Waiting for Priya' }] });
    const full = applyAnswer(once, 'm', introduce(dev, { id: 'l', first_name: 'Leo', avatar: 6 }));
    expect(full[0]).toMatchObject({ can_add: false });
    expect(full[0]?.targets).toHaveLength(3);
    // The same answer again changes nobody.
    expect(applyAnswer(full, 'm', introduce(dev))[0]?.targets).toHaveLength(3);
  });

  it('someone added after a yes does not take the yes back', () => {
    const accepted = { ...ask, status: 'accepted' as const, outcome: 'vouched' as const, can_add: true };
    expect(applyAnswer([accepted], 'm', introduce(dev))[0]).toMatchObject({ status: 'accepted', can_add: false });
  });

  it('a yes and "I can help" hold their chat; a no is over', () => {
    expect(applyAnswer([ask], 'm', { kind: 'help', conversationId: 'c' })[0]).toMatchObject({ status: 'accepted', helped: true, conversation_id: 'c' });
    expect(applyAnswer([toMe], 't', { kind: 'yes', conversationId: 'c' })[0]).toMatchObject({ status: 'accepted', helped: false, conversation_id: 'c' });
    expect(applyAnswer([ask], 'm', { kind: 'no' })[0]).toMatchObject({ status: 'closed', outcome: 'passed' });
    expect(applyAnswer([toMe], 't', { kind: 'no' })[0]).toMatchObject({ status: 'closed', outcome: 'ignored' });
  });

  it('touches only that request, and never one of my own asks', () => {
    const mine = req({ id: 'm', role: 'requester', status: 'waiting' });
    expect(applyAnswer([mine, toMe], 'm', { kind: 'no' })).toEqual([mine, toMe]);
  });
});
