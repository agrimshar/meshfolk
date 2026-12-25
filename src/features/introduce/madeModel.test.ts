import { describe, expect, it } from 'vitest';

import type { ChatListItem, MadeIntroduction, OpenThanks } from '@/lib/api.types';

import { tellsAll } from '../inbox/moment/model';
import { canSendThanks, freshThanks, madeCopy, madeRows, mayBeThanks, thankCopy } from './madeModel';

const now = new Date(2026, 11, 7, 10, 0);
const sam = { id: 'sam', first_name: 'Sam', avatar: 1 };
const ben = { id: 'ben', first_name: 'Ben', avatar: 2 };
const maya = { id: 'maya', first_name: 'Maya', avatar: 3 };
const made = (over: Partial<MadeIntroduction> = {}): MadeIntroduction => ({
  id: 'i',
  people: [ben, maya],
  made_at: new Date(2026, 10, 12, 10, 0).toISOString(),
  closes_at: new Date(2026, 10, 19, 10, 0).toISOString(),
  opened_at: new Date(2026, 10, 14, 10, 0).toISOString(),
  status: 'opened',
  conversation_id: 'c',
  thanks: [],
  ...over,
});

describe('introductions I made', () => {
  it('is two faces, the day they were joined and the thanks', () => {
    const [row] = madeRows([made({ thanks: [{ person: ben, body: 'We are building a tandem.', sent_at: now.toISOString() }] })], now);
    expect(row).toMatchObject({
      first: { face: 2, name: 'Ben' },
      names: 'Ben and Maya',
      date: 'Nov 14',
      thanks: [{ by: 'Ben wrote', text: 'We are building a tandem.' }],
      accessibilityLabel: 'You introduced Ben and Maya. Nov 14',
    });
  });

  it('holds what opened, the last one first, and nothing that waits or closed', () => {
    const list = [
      made({ id: 'waits', status: 'waiting', opened_at: null }),
      made({ id: 'closed', status: 'closed', opened_at: null }),
      made({ id: 'first' }),
      // Asked before the other one, opened after it.
      made({ id: 'last', made_at: new Date(2026, 10, 10).toISOString(), opened_at: new Date(2026, 10, 15).toISOString() }),
    ];
    expect(madeRows(list, now).map((r) => r.id)).toEqual(['last', 'first']);
    expect(JSON.stringify([madeRows(list, now), madeCopy])).not.toMatch(/waiting|closed|reply|yet|\d+ (introductions|people)/i);
  });

  it('keeps the place of someone who left', () => {
    expect(madeRows([made({ people: [null, maya] })], now)[0]).toMatchObject({ first: { face: null, name: '' }, names: 'Maya and someone' });
  });
});

describe('the thank-you', () => {
  const open = (over: Partial<OpenThanks> = {}): OpenThanks => ({ conversation_id: 'c', introducer: sam, other: maya, opened_at: now.toISOString(), ask_now: false, ...over });

  it('starts with words that are true', () => {
    expect(thankCopy(open())).toMatchObject({ thank: 'Thank Sam', draft: 'Thank you for introducing me to Maya.', send: 'Send to Sam' });
    expect(thankCopy(open({ other: null })).draft).toBe('Thank you for the introduction.');
  });

  it('needs words', () => {
    expect(canSendThanks('  ')).toBe(false);
    expect(canSendThanks('Thank you')).toBe(true);
    expect(canSendThanks('x'.repeat(2001))).toBe(false);
  });
});

describe('a thank-you I get', () => {
  const sent = '2026-12-07T09:00:00+00:00';
  const later = '2026-12-07T09:05:00+00:00';
  const list = [made({ thanks: [{ person: ben, body: 'We are building a tandem.', sent_at: sent }] })];
  const chat = (at = sent, unread = true): ChatListItem => ({
    id: 'direct',
    kind: 'direct',
    created_at: sent,
    members: [{ ...ben, role: 'member', left: false }],
    last_message: { id: 7, sender_id: 'ben', sender_first_name: 'Ben', kind: 'text', preview: 'We are', created_at: at },
    unread,
    muted: false,
  });
  const fresh = (over: Partial<Parameters<typeof freshThanks>[0]> = {}) => freshThanks({ list, chats: [chat()], seen: [], readAt: () => undefined, ...over });

  it('is told once, with all of its words', () => {
    const { news } = fresh();
    expect(news).toMatchObject([
      { kind: 'thanked', title: 'Ben wrote to you', words: { text: 'We are building a tandem.' }, line: 'You introduced Ben and Maya.', action: 'Open chat', chat: 'direct' },
    ]);
    expect(tellsAll(news[0], [chat()])).toBe(true);
    expect(tellsAll(news[0], [chat(later)])).toBe(false);
    expect(fresh({ seen: [news[0].key] }).news).toEqual([]);
    expect(fresh({ chats: [chat(sent, false)] }).news).toEqual([]);
    expect(fresh({ chats: [] }).news).toEqual([]);
  });

  it('under a newer message is news only while I have not read as far as that', () => {
    const chats = [chat(later)];
    expect(fresh({ chats })).toEqual({ news: [], ask: 'direct' });
    expect(fresh({ chats, readAt: () => null }).news).toHaveLength(1);
    expect(fresh({ chats, readAt: () => '2026-12-07T08:00:00+00:00' }).news).toHaveLength(1);
    expect(fresh({ chats, readAt: () => '2026-12-07T09:01:00+00:00' })).toEqual({ news: [], ask: null });
  });

  it('is looked for when somebody I introduced writes', () => {
    expect(mayBeThanks(list, [chat()])).toBe('7');
    expect(mayBeThanks(list, [chat(sent, false)])).toBe('');
    expect(mayBeThanks([made({ status: 'waiting' })], [chat()])).toBe('');
  });
});
