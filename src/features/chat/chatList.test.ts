import { describe, expect, it, vi } from 'vitest';

import type { ChatListItem } from '@/lib/api.types';

import { chatRow, chatRows, headerFromList, introLine, nextChatsFrom, previewLine, withChats, withSent, type UnsentMessage } from './chatList';

// A device with a 12-hour clock, whatever the machine that runs this has.
vi.mock('@/lib/clock', async (original) => {
  const real = await original<typeof import('@/lib/clock')>();
  return {
    ...real,
    chatTime: (v: string, now: Date) => real.chatTime(v, now, true),
    chatTimeSpoken: (v: string, now: Date) => real.chatTimeSpoken(v, now, true),
  };
});

const NOW = new Date('2026-12-05T15:00:00Z');
const ME = 'me';

const item: ChatListItem = {
  id: 'c',
  kind: 'intro',
  created_at: '2026-12-05T12:00:00Z',
  members: [
    { id: 's', first_name: 'Sam', avatar: 1, role: 'introducer', left: false },
    { id: 'p', first_name: 'Priya', avatar: 2, role: 'target', left: false },
  ],
  last_message: {
    id: 9,
    sender_id: 'p',
    sender_first_name: 'Priya',
    kind: 'text',
    preview: 'Happy to. Thursday morning works.',
    created_at: '2026-12-05T12:41:00Z',
  },
  unread: true,
  muted: false,
};
const last = item.last_message!;
const systemLine = (preview: string) => ({ ...last, kind: 'system' as const, sender_id: null, sender_first_name: null, preview });

describe('one row of the Chats list', () => {
  it('says who, who introduced whom, the last line and when (frame 31)', () => {
    expect(chatRow(item, ME, NOW)).toEqual({
      id: 'c',
      title: 'Priya and Sam',
      intro: 'Sam introduced you',
      subtitle: 'Priya: Happy to. Thursday morning works.',
      faces: [2, 1],
      time: '12:41 PM',
      unread: true,
      failed: false,
      muted: false,
      accessibilityLabel: 'Priya and Sam. Sam introduced you. Priya: Happy to. Thursday morning works. 12:41 PM.',
      href: '/chat/c',
    });
  });

  it('writes the last line: mine with "You:", a name only in a group, line breaks as spaces', () => {
    const direct = { ...item, kind: 'direct' as const, members: [item.members[0]!] };
    expect(previewLine({ ...direct, last_message: { ...last, sender_id: ME } }, ME)).toBe('You: Happy to. Thursday morning works.');
    expect(previewLine({ ...direct, last_message: { ...last, preview: 'One\n\n two ' } }, ME)).toBe('One two');
    expect(previewLine({ ...item, last_message: systemLine('Sam left the chat.') }, ME)).toBe('Sam left the chat.');
    expect(previewLine({ ...direct, last_message: null }, ME)).toBe('');
  });

  it('says that somebody can help, where the last line is an ask', () => {
    const helped = { ...item, kind: 'direct' as const, members: [item.members[0]!], last_message: { ...last, kind: 'intro' as const, sender_id: ME } };
    expect(previewLine(helped, ME)).toBe('Can help with what you asked.');
    expect(previewLine(helped, 's')).toBe('You said you can help.');
  });

  it('shows my message that did not go, or the last one that waits, over what the server has', () => {
    const waiting: UnsentMessage = { conversationId: 'c', clientId: 'x', body: 'See you\nthere', sentAt: '2026-12-05T14:00:00Z', status: 'pending' };
    const failed: UnsentMessage = { ...waiting, clientId: 'y', body: 'On my way', sentAt: '2026-12-05T13:00:00Z', status: 'failed', code: 'network' };
    const row = (...unsent: UnsentMessage[]) => chatRows(ME, NOW)([item], unsent)[0]!;
    expect(row(waiting)).toMatchObject({ subtitle: 'You: See you there', time: '2:00 PM', failed: false });
    expect(row(waiting, failed)).toMatchObject({ subtitle: 'Not sent: On my way', time: '1:00 PM', failed: true });
    expect(row(failed).accessibilityLabel).toContain('Not sent: On my way');
    expect(row({ ...failed, conversationId: 'another' })).toMatchObject({ failed: false, time: '12:41 PM' });
  });

  it('puts a chat where my unsent message puts it, and hides one that somebody wrote after', () => {
    const newer = { ...item, id: 'n', last_message: { ...last, created_at: '2026-12-05T13:30:00Z' } };
    const waiting: UnsentMessage = { conversationId: 'c', clientId: 'x', body: 'Hi', sentAt: '2026-12-05T14:00:00Z', status: 'pending' };
    expect(chatRows(ME, NOW)([newer, item], [waiting]).map((r) => r.id)).toEqual(['c', 'n']);
    const early = { ...waiting, sentAt: '2026-12-05T12:00:00Z' };
    expect(chatRows(ME, NOW)([newer, item], [early])[1]).toMatchObject({ id: 'c', subtitle: 'Priya: Happy to. Thursday morning works.' });
    // One that failed waits for me, whatever came after it.
    expect(chatRows(ME, NOW)([newer, item], [{ ...early, status: 'failed' }])[1]).toMatchObject({ subtitle: 'Not sent: Hi', time: '12:41 PM' });
  });

  it('has my message as the last line as soon as the server has it', () => {
    const other = { ...item, id: 'n' };
    const message = { id: 12, conversation_id: 'c', sender_id: ME, kind: 'text' as const, body: 'Hi', client_id: 'x', created_at: '2026-12-05T14:00:00Z' };
    const list = withSent([other, item], message);
    expect(list.map((c) => c.id)).toEqual(['c', 'n']);
    expect(previewLine(list[0]!, ME)).toBe('You: Hi');
    // An older one, or a chat that is not in the list, changes nothing.
    expect(withSent([other, item], { ...message, id: 3 })).toEqual([other, item]);
    expect(withSent([other], message)).toEqual([other]);
  });

  it('gives the header its names before the chat is here', () => {
    expect(headerFromList(item)).toEqual({ title: 'Priya and Sam', subtitle: 'Intro by Sam, 3 people', faces: [2, 1] });
    expect(headerFromList({ ...item, kind: 'direct', members: [item.members[0]!] })).toEqual({ title: 'Sam', subtitle: undefined, faces: [1] });
  });

  it('says who introduced whom only where it is known, and not twice', () => {
    const [sam, priya] = item.members;
    const agrim = { id: 'a', first_name: 'Agrim', avatar: 0, role: 'requester' as const, left: false };
    expect(introLine({ ...item, members: [agrim, priya!] })).toBe('You introduced them');
    // The introducer deleted their account: the other person is alone with me.
    expect(introLine({ ...item, members: [priya!] })).toBeNull();
    expect(introLine({ ...item, kind: 'direct', members: [{ ...sam!, role: 'member' }] })).toBeNull();
    const said = systemLine('Sam introduced you. Everyone here can see this chat.');
    expect(introLine({ ...item, last_message: said })).toBeNull();
    // Sam reads the same line in their own words, once.
    const mine = { ...item, members: [agrim, priya!], last_message: said };
    expect(introLine(mine)).toBeNull();
    expect(previewLine(mine, 's')).toBe('You introduced them. Everyone here can see this chat.');
  });
});

describe('the list', () => {
  const chat = (id: string, at: string): ChatListItem => ({ ...item, id, last_message: { ...last, created_at: at } });

  it('asks for the next page from the last chat, by its last message or its start', () => {
    expect(nextChatsFrom([])).toBeUndefined();
    expect(nextChatsFrom([chat('a', '2026-12-05T10:00:00Z')])).toBe('2026-12-05T10:00:00Z');
    expect(nextChatsFrom([{ ...item, last_message: null }])).toBe(item.created_at);
  });

  it('adds a page and keeps each chat once', () => {
    const list = [chat('a', '2026-12-05T10:00:00Z'), chat('b', '2026-12-05T09:00:00Z')];
    const page = [chat('b', '2026-12-05T09:00:00Z'), chat('c', '2026-12-05T08:00:00Z')];
    expect(withChats(list, page).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the row of a chat that did not change', () => {
    const toRows = chatRows(ME, NOW);
    const [a, b] = [chat('a', '2026-12-05T10:00:00Z'), chat('b', '2026-12-05T09:00:00Z')];
    const before = toRows([a, b]);
    const after = toRows([{ ...b, unread: false }, a]);
    expect(after[1]).toBe(before[0]);
    expect(after[0]).not.toBe(before[1]);
  });
});
