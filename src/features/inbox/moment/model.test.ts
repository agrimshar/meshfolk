import { describe, expect, it } from 'vitest';

import { dev, priya, req } from '../testRequests';
import { freshMoments, momentsOf, openAsks } from './model';

const mine = req({ id: 'r', role: 'requester', status: 'accepted', target: priya, conversation_id: 'c1' });
const helped = req({ id: 'h', role: 'requester', status: 'accepted', helped: true, conversation_id: 'direct' });
const introduced = req({
  id: 'v',
  role: 'mutual',
  status: 'accepted',
  outcome: 'vouched',
  targets: [
    { person: priya, status: 'accepted', note: 'n', conversation_id: 'c1' },
    { person: dev, status: 'waiting', note: 'n', conversation_id: null },
  ],
});
const chats = [{ id: 'c1', unread: true }, { id: 'direct', unread: false }];
const fresh = (over: Partial<Parameters<typeof freshMoments>[0]>) =>
  freshMoments({ list: [mine], chats, seen: [], watched: [], ...over }).map((m) => m.title);

describe('the moment of a yes', () => {
  it('tells each person their side of it', () => {
    expect(momentsOf([mine])).toMatchObject([{ key: 'c1', kind: 'introduced', title: 'Sam introduced you to Priya', first: 'me', href: '/chat/c1' }]);
    expect(momentsOf([introduced])).toMatchObject([
      { key: 'c1', kind: 'opened', title: 'Priya said yes. You introduced them.', first: { firstName: 'Agrim' }, second: { firstName: 'Priya' } },
    ]);
    const toMe = req({ id: 't', role: 'target', status: 'accepted', conversation_id: 'c1' });
    expect(momentsOf([toMe])[0]).toMatchObject({ title: 'Sam introduced you to Agrim' });
    expect(momentsOf([helped])[0]).toMatchObject({ kind: 'helped', title: 'Sam can help' });
  });

  it('says nothing about an ask that is open or closed, nor about my own help', () => {
    expect(momentsOf([req({ id: 'w', role: 'requester', status: 'waiting' }), req({ id: 'c', role: 'requester', status: 'closed' })])).toEqual([]);
    expect(momentsOf([req({ id: 'x', role: 'mutual', status: 'accepted', helped: true, targets: [], conversation_id: 'direct' })])).toEqual([]);
  });

  it('is news until the chat is opened, on any phone, and once on this one', () => {
    expect(fresh({})).toEqual(['Sam introduced you to Priya']);
    expect(fresh({ seen: ['c1'] })).toEqual([]);
    expect(fresh({ chats: [{ id: 'c1', unread: false }] })).toEqual([]);
    // I left the chat, or the list is not here yet.
    expect(fresh({ chats: [] })).toEqual([]);
    expect(fresh({ chats: undefined })).toEqual([]);
  });

  it('"Sam can help" is news where the ask was last seen open, once for each ask', () => {
    expect(fresh({ list: [helped] })).toEqual([]);
    expect(fresh({ list: [helped], watched: ['h'] })).toEqual(['Sam can help']);
    const again = { ...helped, id: 'h2' };
    expect(fresh({ list: [again, helped], watched: ['h', 'h2'], seen: ['direct:h'] })).toEqual(['Sam can help']);
  });

  it('watches my asks and those I introduced for, while they are open', () => {
    const open = [req({ id: 'w', role: 'requester', status: 'waiting' }), req({ id: 'n', role: 'mutual', status: 'needs_answer' })];
    expect(openAsks([...open, mine, req({ id: 't', role: 'target', status: 'needs_answer' })])).toEqual(['w', 'n']);
  });
});
