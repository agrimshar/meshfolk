import { describe, expect, it } from 'vitest';

import type { ChatDetail, ChatListItem, ChatMember, Message } from '@/lib/api.types';

import {
  chatHeader,
  chatTitle,
  chatRow,
  firstHelloLine,
  focusMember,
  groupMenu,
  introSubtitle,
  previewLine,
  readReceipt,
  threadItems,
  typingName,
} from './model';

const NOW = new Date('2026-12-05T15:00:00Z');
const ME = 'me';

const member = (over: Partial<ChatMember> & Pick<ChatMember, 'id' | 'first_name' | 'role'>): ChatMember => ({
  avatar: 1,
  joined_at: '2026-12-05T12:00:00Z',
  left_at: null,
  read_at: null,
  ...over,
});

const msg = (id: number, over: Partial<Message> = {}): Message => ({
  id,
  conversation_id: 'c',
  sender_id: ME,
  kind: 'text',
  body: `message ${id}`,
  client_id: null,
  created_at: `2026-12-05T12:${String(id).padStart(2, '0')}:00Z`,
  ...over,
});

describe('readReceipt (the read line)', () => {
  const sent = { created_at: '2026-12-05T12:30:00Z' };

  it('direct: "Read 12:41" once read at or after the message, else "Sent"', () => {
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-05T12:41:00Z' })], NOW)).toBe('Read 12:41');
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-05T12:30:00Z' })], NOW)).toBe('Read 12:30');
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-05T12:29:00Z' })], NOW)).toBe('Sent');
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member' })], NOW)).toBe('Sent');
  });

  it('group: everyone read -> the time the last of them did; some -> their names', () => {
    const priya = member({ id: 'p', first_name: 'Priya', role: 'target', read_at: '2026-12-05T12:35:00Z' });
    const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', read_at: '2026-12-05T12:41:00Z' });
    expect(readReceipt('intro', sent, [priya, sam], NOW)).toBe('Read 12:41');
    const samUnread = { ...sam, read_at: '2026-12-05T12:00:00Z' };
    expect(readReceipt('intro', sent, [priya, samUnread], NOW)).toBe('Read by Priya');
  });

  it('group: a member who left before the message does not count', () => {
    const priya = member({ id: 'p', first_name: 'Priya', role: 'target', read_at: '2026-12-05T12:41:00Z' });
    const leftSam = member({ id: 's', first_name: 'Sam', role: 'introducer', left_at: '2026-12-05T12:10:00Z' });
    expect(readReceipt('intro', sent, [priya, leftSam], NOW)).toBe('Read 12:41');
  });

  it('writes the date when it was read on an earlier day', () => {
    const older = { created_at: '2026-11-20T10:00:00Z' };
    expect(readReceipt('direct', older, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-11-20T11:00:00Z' })], NOW)).toBe('Read Nov 20');
  });
});

describe('threadItems', () => {
  const sam = member({ id: 's', first_name: 'Sam', role: 'member', avatar: 1, read_at: '2026-12-05T12:41:00Z' });

  it('is newest first and puts the read line under my newest stored message only', () => {
    const items = threadItems({
      kind: 'direct',
      messages: [msg(1), msg(2, { sender_id: 's' }), msg(3)],
      local: [],
      myId: ME,
      members: [sam],
      now: NOW,
    });
    expect(items.map((i) => i.key)).toEqual(['m:3', 'm:2', 'm:1']);
    expect(items.map((i) => (i.type === 'bubble' ? i.kind : 'system'))).toEqual(['mine', 'theirs', 'mine']);
    expect(items.map((i) => (i.type === 'bubble' ? i.receipt : null))).toEqual(['Read 12:41', null, null]);
  });

  it('draws the read line only when nothing follows my newest message (frames 13, 26 vs 33, 42)', () => {
    const replied = threadItems({
      kind: 'direct',
      messages: [msg(1), msg(2, { sender_id: 's' })],
      local: [],
      myId: ME,
      members: [sam],
      now: NOW,
    });
    expect(replied.every((i) => i.type !== 'bubble' || i.receipt === null)).toBe(true);
    const systemAfter = threadItems({
      kind: 'intro',
      messages: [msg(1), msg(2, { sender_id: null, kind: 'system', body: 'Sam left' })],
      local: [],
      myId: ME,
      members: [sam],
      now: NOW,
    });
    expect(systemAfter.every((i) => i.type !== 'bubble' || i.receipt === null)).toBe(true);
    const last = threadItems({ kind: 'direct', messages: [msg(2, { sender_id: 's' }), msg(3)], local: [], myId: ME, members: [sam], now: NOW });
    expect(last[0]?.key).toBe('m:3');
    expect(last[0]?.type === 'bubble' && last[0].receipt).toBeTruthy();
  });

  it('shows queued and failed messages first, and no read line while my newest is not stored', () => {
    const items = threadItems({
      kind: 'direct',
      messages: [msg(3)],
      local: [
        { clientId: 'x', body: 'queued', sentAt: '2026-12-05T13:00:00Z', status: 'pending' },
        { clientId: 'y', body: 'failed', sentAt: '2026-12-05T13:01:00Z', status: 'failed' },
      ],
      myId: ME,
      members: [sam],
      now: NOW,
    });
    expect(items.map((i) => i.key)).toEqual(['local:y', 'local:x', 'm:3']);
    expect(items[0]).toMatchObject({ failed: true, retryKey: 'y', receipt: null });
    expect(items[1]).toMatchObject({ pending: true, failed: false, retryKey: null });
    expect(items.every((i) => i.type !== 'bubble' || i.receipt === null)).toBe(true);
  });

  it('shows a message once when the server already has its client_id', () => {
    const items = threadItems({
      kind: 'direct',
      messages: [msg(4, { client_id: 'x', body: 'hello' })],
      local: [{ clientId: 'x', body: 'hello', sentAt: '2026-12-05T13:00:00Z', status: 'pending' }],
      myId: ME,
      members: [sam],
      now: NOW,
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.key).toBe('m:4');
  });

  it('marks the introducer\'s first message and names senders in a group (frame 26)', () => {
    const introducer = member({ id: 's', first_name: 'Sam', role: 'introducer', avatar: 1 });
    const agrim = member({ id: 'a', first_name: 'Agrim', role: 'requester', avatar: 0 });
    const items = threadItems({
      kind: 'intro',
      messages: [
        msg(1, { sender_id: null, kind: 'system', body: 'Sam introduced you. Everyone here can see this chat.' }),
        msg(2, { sender_id: 's', kind: 'intro', body: 'Priya, meet Agrim.' }),
        msg(3, { sender_id: 'a', body: 'Thanks Sam.' }),
      ],
      local: [],
      myId: ME,
      members: [introducer, agrim],
      now: NOW,
    });
    expect(items[0]).toMatchObject({ type: 'bubble', kind: 'card', senderName: 'Agrim' });
    expect(items[1]).toMatchObject({ type: 'bubble', kind: 'intro', senderName: 'Sam', senderFace: 1 });
    expect(items[2]).toEqual({ type: 'system', key: 'm:1', text: 'Sam introduced you. Everyone here can see this chat.' });
  });
});

describe('chat words', () => {
  const priya = member({ id: 'p', first_name: 'Priya', role: 'target', avatar: 2 });
  const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', avatar: 1 });
  const agrim = member({ id: 'a', first_name: 'Agrim', role: 'requester', avatar: 0 });

  it('titles a group with the introduced person first and the introducer last', () => {
    const detail: ChatDetail = {
      id: 'c',
      kind: 'intro',
      created_at: '2026-12-05T12:00:00Z',
      me: { role: 'target', read_at: null, muted: false, left_at: null },
      members: [sam, agrim],
    };
    expect(chatHeader(detail, { empty: false })).toEqual({
      title: 'Agrim and Sam',
      subtitle: 'Intro by Sam, 3 people',
      faces: [0, 1],
    });
    expect(focusMember(detail)?.first_name).toBe('Agrim');
    expect(groupMenu(agrim, false)).toMatchObject({
      viewProfileLabel: "View Agrim's profile",
      muteLabel: 'Mute',
      muteSub: 'No notifications from this chat.',
      reportLabel: 'Report Agrim',
      leaveLabel: 'Leave chat',
    });
    expect(groupMenu(agrim, true).muteLabel).toBe('Unmute');
  });

  it('counts only people still in the chat', () => {
    expect(
      introSubtitle('requester', [
        { role: 'introducer', first_name: 'Sam', left: true },
        { role: 'target', first_name: 'Priya', left: false },
      ]),
    ).toBe('Intro by Sam, 2 people');
    expect(introSubtitle('introducer', [{ role: 'target', first_name: 'Priya', left: false }])).toBe('Intro by you, 2 people');
  });

  it('after a member deleted their account: the two left see each other, never "Intro by you" for someone else', () => {
    // The introducer deleted: Agrim (requester) and Priya (target) remain.
    expect(introSubtitle('requester', [{ role: 'target', first_name: 'Priya', left: false }])).toBe('2 people');
    expect(introSubtitle('target', [{ role: 'requester', first_name: 'Agrim', left: false }])).toBe('2 people');
    // The target deleted: Agrim and Sam remain.
    expect(introSubtitle('requester', [{ role: 'introducer', first_name: 'Sam', left: false }])).toBe('Intro by Sam, 2 people');
    expect(introSubtitle('introducer', [{ role: 'requester', first_name: 'Agrim', left: false }])).toBe('Intro by you, 2 people');
    const detail: ChatDetail = {
      id: 'c',
      kind: 'intro',
      created_at: '2026-12-05T12:00:00Z',
      me: { role: 'requester', read_at: null, muted: false, left_at: null },
      members: [member({ id: 'p', first_name: 'Priya', role: 'target', avatar: 2 })],
    };
    expect(chatHeader(detail, { empty: false })).toEqual({ title: 'Priya', subtitle: '2 people', faces: [2] });
    // The header and the menu are about the one person left.
    expect(focusMember(detail)?.first_name).toBe('Priya');
    const targetGone: ChatDetail = { ...detail, members: [member({ id: 's', first_name: 'Sam', role: 'introducer' })] };
    expect(chatHeader(targetGone, { empty: false })).toEqual({ title: 'Sam', subtitle: 'Intro by Sam, 2 people', faces: [1] });
    expect(focusMember(targetGone)?.first_name).toBe('Sam');
    expect(chatTitle([{ role: 'introducer', first_name: 'Sam' }])).toBe('Sam');
  });

  it('does not count me after I left: I read the count the others see', () => {
    const others = [
      { role: 'introducer' as const, first_name: 'Sam', left: false },
      { role: 'target' as const, first_name: 'Priya', left: false },
    ];
    expect(introSubtitle('requester', others)).toBe('Intro by Sam, 3 people');
    expect(introSubtitle('requester', others, true)).toBe('Intro by Sam, 2 people');
    const detail: ChatDetail = {
      id: 'c',
      kind: 'intro',
      created_at: '2026-12-05T12:00:00Z',
      me: { role: 'requester', read_at: null, muted: false, left_at: '2026-12-05T13:00:00Z' },
      members: [
        member({ id: 's', first_name: 'Sam', role: 'introducer' }),
        member({ id: 'p', first_name: 'Priya', role: 'target' }),
      ],
    };
    expect(chatHeader(detail, { empty: false }).subtitle).toBe('Intro by Sam, 2 people');
  });

  it('writes the first hello (frame 18)', () => {
    const detail: ChatDetail = {
      id: 'c',
      kind: 'direct',
      created_at: '2026-12-05T14:59:00Z',
      me: { role: 'member', read_at: null, muted: false, left_at: null },
      members: [member({ id: 'p', first_name: 'Priya', role: 'member', avatar: 2 })],
    };
    const met = { kind: 'met' as const, connected_at: '2026-12-05T14:58:00Z', introduced_by_name: null };
    expect(chatHeader(detail, { empty: true, contact: met, now: NOW })).toEqual({
      title: 'Priya',
      subtitle: 'Met in person, just now',
      faces: [2],
    });
    expect(chatHeader(detail, { empty: false, contact: met, now: NOW }).subtitle).toBeUndefined();
    expect(firstHelloLine('Priya', met)).toBe('You and Priya met in person. Only you two can see this chat.');
  });

  it('writes the Chats list rows (frame 31)', () => {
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
    expect(chatRow(item, ME)).toMatchObject({
      title: 'Priya and Sam',
      subtitle: 'Priya: Happy to. Thursday morning works.',
      faces: [2, 1],
      href: '/chat/c',
    });
    expect(previewLine('direct', { ...item.last_message!, sender_id: ME }, ME)).toBe('You: Happy to. Thursday morning works.');
  });

  it('names who is typing', () => {
    expect(typingName(['s'], [priya, sam])).toBe('Sam');
    expect(typingName([], [priya, sam])).toBeNull();
  });
});
