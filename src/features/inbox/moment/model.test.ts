import { describe, expect, it } from 'vitest';

import { dev, priya, req } from '../testRequests';
import { freshMoments, momentsOf, openAsks, tellsAll, type MomentChat } from './model';

const NOTE = 'Agrim is easy to work with.';
const mine = req({ id: 'r', role: 'requester', status: 'accepted', target: priya, conversation_id: 'c1', vouch_note: NOTE });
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
const chats: MomentChat[] = [
  { id: 'c1', unread: true },
  { id: 'direct', unread: true },
];
const fresh = (over: Partial<Parameters<typeof freshMoments>[0]>) =>
  freshMoments({ list: [mine], chats, seen: [], watched: [], ...over }).map((m) => m.title);

describe('the moment of a yes', () => {
  it('tells each of the two who brought them together, in his words, and leads to the first hello', () => {
    expect(momentsOf([mine])).toMatchObject([
      {
        key: 'c1',
        kind: 'introduced',
        title: 'Sam introduced you to Priya',
        first: 'me',
        by: { firstName: 'Sam' },
        // I never knew who Sam had in mind, and his words were for her.
        covered: true,
        words: { by: 'Sam wrote to Priya', text: NOTE },
        action: 'Say hello to Priya',
        chat: 'c1',
      },
    ]);
    const toMe = req({ id: 't', role: 'target', status: 'accepted', conversation_id: 'c1', vouch_note: NOTE });
    expect(momentsOf([toMe])[0]).toMatchObject({ title: 'Sam introduced you to Agrim', covered: false, words: { by: 'Sam wrote' }, action: 'Say hello to Agrim' });
  });

  it('puts the one who introduced them in the picture, also for himself', () => {
    expect(momentsOf([introduced])).toMatchObject([
      { kind: 'opened', title: 'Priya said yes', line: 'You introduced them.', first: { firstName: 'Agrim' }, second: { firstName: 'Priya' }, by: 'me', action: 'Open chat' },
    ]);
    expect(momentsOf([helped])[0]).toMatchObject({ kind: 'helped', title: 'Sam can help' });
    expect(momentsOf([helped])[0].by).toBeUndefined();
  });

  it('says nothing about an ask that is open or closed, nor about my own help', () => {
    expect(momentsOf([req({ id: 'w', role: 'requester', status: 'waiting' }), req({ id: 'c', role: 'requester', status: 'closed' })])).toEqual([]);
    expect(momentsOf([req({ id: 'x', role: 'mutual', status: 'accepted', helped: true, targets: [], conversation_id: 'direct' })])).toEqual([]);
  });

  it('is news until its chat is read, on any phone, and once on this one', () => {
    expect(fresh({})).toEqual(['Sam introduced you to Priya']);
    expect(fresh({ seen: ['c1'] })).toEqual([]);
    expect(fresh({ chats: [{ id: 'c1', unread: false }] })).toEqual([]);
    // I left the chat, or the list is not here yet.
    expect(fresh({ chats: [] })).toEqual([]);
    expect(fresh({ chats: undefined })).toEqual([]);
  });

  it('"Sam can help" is news where the ask was last seen open, until our chat is read, once for each ask', () => {
    expect(fresh({ list: [helped] })).toEqual([]);
    expect(fresh({ list: [helped], watched: ['h'] })).toEqual(['Sam can help']);
    expect(fresh({ list: [helped], watched: ['h'], chats: [{ id: 'direct', unread: false }] })).toEqual([]);
    const again = { ...helped, id: 'h2' };
    expect(fresh({ list: [again, helped], watched: ['h', 'h2'], seen: ['direct:h'] })).toEqual(['Sam can help']);
  });

  it('leaves nothing to read in a chat that holds only the introduction, so no other phone tells it', () => {
    const [m] = momentsOf([mine]);
    const last = (kind: 'intro' | 'text' | 'system') => [{ id: 'c1', unread: true, last_message: { kind, created_at: '2026-12-05T14:00:00Z' } }];
    expect(tellsAll(m, last('intro'))).toBe(true);
    // Priya was faster: her words are still to be read.
    expect(tellsAll(m, last('text'))).toBe(false);
    expect(tellsAll(m, [{ id: 'c1', unread: true, last_message: null }])).toBe(false);
    expect(tellsAll(m, undefined)).toBe(false);
  });

  it('watches my asks and those I introduced for, while they are open', () => {
    const open = [req({ id: 'w', role: 'requester', status: 'waiting' }), req({ id: 'n', role: 'mutual', status: 'needs_answer' })];
    expect(openAsks([...open, mine, req({ id: 't', role: 'target', status: 'needs_answer' })])).toEqual(['w', 'n']);
  });
});
