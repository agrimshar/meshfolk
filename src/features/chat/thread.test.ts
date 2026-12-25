import { describe, expect, it, vi } from 'vitest';

import type { ChatMember, Message } from '@/lib/api.types';

import {
  askLine,
  messageMenu,
  messageMenuLabel,
  newestFromOthers,
  newestToRead,
  notSent,
  openingReaders,
  readReceipt,
  spokenAuthor,
  steadyRows,
  threadItems,
  threadNews,
  threadRows,
  typingName,
  type BubbleItemVM,
  type LocalMessage,
} from './thread';

// A device with a 12-hour clock, whatever the machine that runs this has.
vi.mock('@/lib/clock', async (original) => {
  const real = await original<typeof import('@/lib/clock')>();
  return { ...real, clockLabel: (v: string) => real.clockLabel(v, true) };
});

const NOW = new Date('2026-12-05T15:00:00Z');
const ME = 'me';

const member = (over: Partial<ChatMember> & Pick<ChatMember, 'id' | 'first_name' | 'role'>): ChatMember => ({
  avatar: 1,
  joined_at: '2026-12-05T12:00:00Z',
  left_at: null,
  read_at: null,
  kind: null,
  introduced_by_name: null,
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

  it('direct: "Read 12:41 PM" once read at or after the message, else "Sent"', () => {
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-05T12:41:00Z' })], NOW)).toBe('Read 12:41 PM');
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-05T12:30:00Z' })], NOW)).toBe('Read 12:30 PM');
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-05T12:29:00Z' })], NOW)).toBe('Sent');
    expect(readReceipt('direct', sent, [member({ id: 's', first_name: 'Sam', role: 'member' })], NOW)).toBe('Sent');
  });

  it('group: everyone read -> the time the last of them did; some -> their names', () => {
    const priya = member({ id: 'p', first_name: 'Priya', role: 'target', read_at: '2026-12-05T12:35:00Z' });
    const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', read_at: '2026-12-05T12:41:00Z' });
    expect(readReceipt('intro', sent, [priya, sam], NOW)).toBe('Read 12:41 PM');
    const samUnread = { ...sam, read_at: '2026-12-05T12:00:00Z' };
    expect(readReceipt('intro', sent, [priya, samUnread], NOW)).toBe('Read by Priya');
  });

  it('group: a member who left before the message does not count', () => {
    const priya = member({ id: 'p', first_name: 'Priya', role: 'target', read_at: '2026-12-05T12:41:00Z' });
    const leftSam = member({ id: 's', first_name: 'Sam', role: 'introducer', left_at: '2026-12-05T12:10:00Z' });
    expect(readReceipt('intro', sent, [priya, leftSam], NOW)).toBe('Read 12:41 PM');
  });

  it('writes the date when it was read on an earlier day', () => {
    const older = { created_at: '2026-11-20T10:00:00Z' };
    expect(readReceipt('direct', older, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-11-20T11:00:00Z' })], NOW)).toBe('Read Nov 20');
  });

  it('calls yesterday what the day above the messages calls it', () => {
    const yesterday = { created_at: '2026-12-04T10:00:00Z' };
    expect(readReceipt('direct', yesterday, [member({ id: 's', first_name: 'Sam', role: 'member', read_at: '2026-12-04T11:00:00Z' })], NOW)).toBe('Read yesterday');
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
    expect(items.map((i) => (i.type === 'bubble' ? i.receipt : null))).toEqual(['Read 12:41 PM', null, null]);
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
    expect(items[0]).toMatchObject({ failed: true, retryKey: 'y', receipt: null, notSent: { line: 'Not sent.', fix: 'again' } });
    expect(items[1]).toMatchObject({ pending: true, failed: false, retryKey: null, notSent: null });
    expect(items.every((i) => i.type !== 'bubble' || i.receipt === null)).toBe(true);
  });

  it('holds the place of the read line from the moment I send, and says when it has to wait', () => {
    const send = (online?: boolean) =>
      threadItems({
        kind: 'direct',
        messages: [msg(3)],
        local: ['2026-12-05T13:00:00Z', '2026-12-05T13:00:09Z'].map((sentAt, i) => ({ clientId: `q${i}`, body: 'queued', sentAt, status: 'pending' as const })),
        myId: ME,
        members: [sam],
        online,
        now: NOW,
      }).map((i) => (i.type === 'bubble' ? i.receipt : 'system'));
    expect(send()).toEqual(['Sending', null, null]);
    expect(send(false)).toEqual(['Waiting to send', null, null]);
  });

  it('says where an ask comes from that "I can help" brought into a direct chat, and shows no read line under it', () => {
    const ask = msg(4, { kind: 'intro', body: 'Hi Sam, could you help me with my pitch?' });
    const thread = (messages: Message[], myId: string, members = [sam]) =>
      threadItems({ kind: 'direct', messages, local: [], myId, members, now: NOW });
    const asked = thread([msg(3), ask], ME);
    expect(asked.map((i) => i.key)).toEqual(['m:4', 'm:4:ask', 'm:3']);
    expect(asked[0]).toMatchObject({ kind: 'mine', receipt: null });
    expect(asked[1]).toMatchObject({ type: 'system', text: 'You asked this, and Sam can help.' });
    const agrim = member({ id: ME, first_name: 'Agrim', role: 'member' });
    expect(thread([ask], 's', [agrim])[1]).toMatchObject({ text: 'Agrim asked this, and you can help.' });
    // The one who asked hears it: nothing of it was written while I was looking.
    expect(threadNews(thread([msg(3)], ME), asked)).toBe(askLine(true, 'Sam'));
    expect(threadNews(asked, asked)).toBeNull();
    // The days and the runs do not count the line as somebody's message.
    expect(threadRows(asked, NOW).map((r) => [r.day, r.position])).toEqual([[null, 'single'], [null, 'single'], ['Today', 'single']]);
  });

  it('tells the introducer that they introduced the others', () => {
    const line = msg(1, { sender_id: null, kind: 'system', body: 'Sam introduced you. Everyone here can see this chat.' });
    const left = msg(2, { sender_id: null, kind: 'system', body: 'Priya left' });
    const read = (introducer: boolean) =>
      threadItems({ kind: 'intro', messages: [line, left], local: [], myId: ME, members: [], introducer, now: NOW }).map((i) => i.text);
    expect(read(true)).toEqual(['Priya left', 'You introduced them. Everyone here can see this chat.']);
    expect(read(false)[1]).toBe(line.body);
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
    expect(items[2]).toEqual({
      type: 'system',
      key: 'm:1',
      text: 'Sam introduced you. Everyone here can see this chat.',
      sentAt: '2026-12-05T12:01:00Z',
    });
  });
});

describe('who wrote it', () => {
  const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', avatar: 1, kind: 'met' });
  const priya = member({ id: 'p', first_name: 'Priya', role: 'target', avatar: 2, kind: 'introduced' });

  it('links others\' sender lines in a group chat, never mine, never in a direct chat', () => {
    const agrim = member({ id: 'a', first_name: 'Agrim', role: 'requester', kind: 'introduced' });
    const group = threadItems({
      kind: 'intro',
      messages: [msg(2, { sender_id: 's', kind: 'intro', body: 'Priya, meet Agrim.' }), msg(3, { sender_id: 'a', body: 'Hi' }), msg(4)],
      local: [],
      myId: ME,
      members: [sam, agrim],
      now: NOW,
    });
    expect(group[0]).not.toHaveProperty('senderHref');
    expect(group[1]).toMatchObject({ senderName: 'Agrim', senderHref: '/intro/a', senderLabel: "View Agrim's profile" });
    expect(group[2]).toMatchObject({ senderName: 'Sam', senderHref: '/person/s', senderLabel: "View Sam's profile" });
    const direct = threadItems({ kind: 'direct', messages: [msg(5, { sender_id: 's' })], local: [], myId: ME, members: [sam], now: NOW });
    expect(direct[0]).not.toHaveProperty('senderHref');
  });

  it('does not link a sender we are not connected to', () => {
    const stranger = member({ id: 'x', first_name: 'Xan', role: 'requester', kind: null });
    const items = threadItems({ kind: 'intro', messages: [msg(6, { sender_id: 'x' })], local: [], myId: ME, members: [stranger], now: NOW });
    expect(items[0]).toMatchObject({ senderName: 'Xan' });
    expect(items[0]).not.toHaveProperty('senderHref');
  });

  it('names who is typing', () => {
    expect(typingName(['s'], [priya, sam])).toBe('Sam');
    expect(typingName([], [priya, sam])).toBeNull();
  });
});

describe('the thread: authors, days, runs, news, one message', () => {
  const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', avatar: 1, kind: 'met' });
  const priya = member({ id: 'p', first_name: 'Priya', role: 'target', avatar: 2, kind: 'introduced' });
  const items = (messages: Message[], local: LocalMessage[] = [], kind: 'direct' | 'intro' = 'intro') =>
    threadItems({ kind, messages, local, myId: ME, members: [sam, priya], now: NOW });
  const failed: LocalMessage = { clientId: 'x', body: 'Hi', sentAt: '2026-12-05T13:00:00Z', status: 'failed' };
  const bubbles = (list: ReturnType<typeof items>) => list.filter((i): i is BubbleItemVM => i.type === 'bubble');

  it('says who wrote every message and its state, also where no name is drawn', () => {
    const list = bubbles(items([msg(1, { sender_id: 's' }), msg(2)], [failed, { ...failed, clientId: 'y', status: 'pending' }], 'direct'));
    expect(list.map(spokenAuthor).sort()).toEqual(['Sam', 'You', 'You, not sent', 'You, sending']);
    expect(list.find((i) => i.author === 'Sam')).toMatchObject({ authorId: 's', messageId: 1 });
    expect(list.find((i) => i.author === 'Sam')).not.toHaveProperty('senderHref');
    expect(list.find((i) => i.failed)).toMatchObject({ authorId: null, messageId: null, sentAt: failed.sentAt });
  });

  describe('whom an opening line was written for', () => {
    const agrim = member({ id: 'a', first_name: 'Agrim', role: 'requester' });
    const chat = (role: 'requester' | 'target' | 'introducer', members: ChatMember[]) =>
      ({ kind: 'intro' as const, me: { role, read_at: null, muted: false, left_at: null }, members });
    const says = (id: number, body: string, sender = 's') => msg(id, { kind: 'intro', sender_id: sender, body });
    /** What stands over each line and what is said before it, oldest first. */
    const over = (detail: ReturnType<typeof chat>, messages: Message[], more: { whole?: boolean; asked?: boolean } = {}) => {
      const newestFirst = [...messages].reverse();
      const readers = openingReaders({ messages: newestFirst, detail, whole: true, asked: false, ...more });
      const list = bubbles(threadItems({ kind: 'intro', messages: newestFirst, local: [], myId: ME, members: detail.members, readers, now: NOW }));
      return list.reverse().map((i) => [i.senderName, spokenAuthor(i)]);
    };
    const two = [msg(1, { sender_id: null, kind: 'system' }), says(2, 'Agrim builds things.'), says(3, 'Priya knows seed rounds.'), msg(4, { sender_id: 'p' })];

    it('two lines: the first for who comes first, the second for the other', () => {
      expect(over(chat('requester', [priya, sam]), two)).toEqual([['Sam to you', 'Sam to you'], ['Sam to Priya', 'Sam to Priya'], ['Priya', 'Priya']]);
      expect(over(chat('target', [agrim, sam]), two.slice(0, 3))).toEqual([['Sam to Agrim', 'Sam to Agrim'], ['Sam to you', 'Sam to you']]);
      const mine = [says(2, 'Agrim builds things.', ME), says(3, 'Priya knows seed rounds.', ME)];
      expect(over(chat('introducer', [agrim, priya]), mine)).toEqual([['To Agrim', 'You to Agrim'], ['To Priya', 'You to Priya']]);
      // Each line keeps its own words over it.
      const items = threadItems({ kind: 'intro', messages: [...mine].reverse(), local: [], myId: ME, members: [agrim, priya], readers: new Map([[2, 'Agrim'], [3, 'Priya']]), now: NOW });
      expect(threadRows(items, NOW).map((r) => r.position)).toEqual(['single', 'single']);
    });

    it('one line: known after an ask, and always to the one it was for', () => {
      const one = [two[0], two[2]];
      expect(over(chat('requester', [priya, sam]), one, { asked: true })).toEqual([['Sam to Priya', 'Sam to Priya']]);
      expect(over(chat('introducer', [agrim, priya]), [says(3, 'Priya knows seed rounds.', ME)], { asked: true })).toEqual([['To Priya', 'You to Priya']]);
      expect(over(chat('target', [agrim, sam]), one)).toEqual([['Sam to you', 'Sam to you']]);
      // The same words to both, or an ask that this phone does not have any more.
      expect(over(chat('requester', [priya, sam]), one)).toEqual([['Sam', 'Sam']]);
      expect(over(chat('introducer', [agrim, priya]), [says(3, 'Meet each other.', ME)])).toEqual([[undefined, 'You']]);
    });

    it('waits for the rest of the chat before one line counts as the only one', () => {
      expect(over(chat('target', [agrim, sam]), two.slice(2, 3), { whole: false })).toEqual([['Sam', 'Sam']]);
    });

    it('names nobody who has deleted their account, and nothing in a direct chat', () => {
      expect(over(chat('requester', [sam]), two.slice(0, 3))).toEqual([['Sam to you', 'Sam to you'], ['Sam', 'Sam']]);
      expect(openingReaders({ messages: two, detail: { ...chat('requester', [sam]), kind: 'direct' }, whole: true, asked: true }).size).toBe(0);
    });
  });

  it('starts a day above its first message only', () => {
    const rows = threadRows(
      items([
        msg(1, { created_at: '2026-11-12T09:00:00Z' }),
        msg(2, { created_at: '2026-12-03T23:59:00Z' }),
        msg(3, { created_at: '2026-12-04T00:01:00Z', sender_id: null, kind: 'system', body: 'Priya left the chat.' }),
        msg(4, { created_at: '2026-12-05T08:00:00Z' }),
        msg(5, { created_at: '2026-12-05T14:00:00Z' }),
      ]),
      NOW,
    );
    expect(rows.map((r) => r.day)).toEqual([null, 'Today', 'Yesterday', 'Thursday', 'Nov 12']);
  });

  it('joins messages of one person within ten minutes, on one day, until something comes between', () => {
    const at = (time: string, over: Partial<Message> = {}) => ({ created_at: `2026-12-05T${time}:00Z`, ...over });
    const positions = (messages: Message[], local: LocalMessage[] = []) => threadRows(items(messages, local), NOW).map((r) => r.position).reverse();
    const samAt = (time: string) => at(time, { sender_id: 's' });
    expect(positions([msg(1, samAt('12:00')), msg(2, samAt('12:01')), msg(3, samAt('12:09'))])).toEqual(['first', 'middle', 'last']);
    expect(positions([msg(1, samAt('12:00')), msg(2, samAt('12:10'))])).toEqual(['single', 'single']);
    expect(positions([msg(1, samAt('12:00')), msg(2, at('12:01', { sender_id: 'p' })), msg(3, samAt('12:02'))])).toEqual(['single', 'single', 'single']);
    // The introduction stands alone; so does a message that failed.
    expect(positions([msg(1, { ...samAt('12:00'), kind: 'intro' }), msg(2, samAt('12:01')), msg(3, samAt('12:02'))])).toEqual(['single', 'first', 'last']);
    expect(positions([msg(1, at('12:59'))], [failed])).toEqual(['single', 'single']);
    expect(positions([msg(1, at('12:59'))], [{ ...failed, status: 'pending' }])).toEqual(['first', 'last']);
    // Two people with one first name stay apart.
    const twins = [sam, member({ id: 's2', first_name: 'Sam', role: 'target' })];
    const list = threadItems({ kind: 'intro', messages: [msg(1, samAt('12:00')), msg(2, at('12:01', { sender_id: 's2' }))], local: [], myId: ME, members: twins, now: NOW });
    expect(threadRows(list, NOW).map((r) => r.position)).toEqual(['single', 'single']);
  });

  it('keeps every row that did not change, so one new message draws itself and the one before it', () => {
    const rowsOf = steadyRows();
    const drawn = (before: ReturnType<typeof rowsOf>, now: typeof before) => now.filter((row) => !before.includes(row)).map((r) => r.item.key);
    const old = [msg(1, { sender_id: null, kind: 'system', body: 'Sam introduced you.' }), msg(2, { kind: 'intro', sender_id: 's' }), msg(3, { sender_id: 'p' }), msg(4), msg(5)];
    // The server's answer is a copy: the words count, not the objects.
    const copy = () => old.map((m) => ({ ...m }));
    const one = rowsOf(items(old, [failed]), NOW);
    const same = rowsOf(items(copy(), [{ ...failed }]), NOW);
    expect(same.every((row, i) => row === one[i])).toBe(true);
    const plain = rowsOf(items(copy()), NOW);
    expect(drawn(plain, rowsOf(items([...copy(), msg(6, { sender_id: 's' })]), NOW))).toEqual(['m:6', 'm:5']);
    // An older page above, and the day that it takes over.
    const today = rowsOf(items(copy()), NOW);
    expect(drawn(today, rowsOf(items([msg(0, { created_at: '2026-12-05T11:00:00Z' }), ...copy()]), NOW))).toEqual(['m:1', 'm:0']);
    // Midnight.
    expect(drawn(rowsOf(items(copy()), NOW), rowsOf(items(copy()), new Date('2026-12-06T15:00:00Z')))).toEqual(['m:1']);
    // Another name: only her messages.
    const renamed = threadItems({ kind: 'intro', messages: copy(), local: [], myId: ME, members: [sam, { ...priya, first_name: 'Pri' }], now: NOW });
    expect(drawn(rowsOf(items(copy()), NOW), rowsOf(renamed, NOW))).toEqual(['m:3']);
  });

  it('speaks what others wrote since, oldest first, and nothing else', () => {
    const before = items([msg(5)]);
    expect(threadNews(before, items([msg(5), msg(6, { sender_id: 's', body: 'Hello' }), msg(7), msg(8, { sender_id: 'p', body: 'Hi both' })]))).toBe('Sam: Hello\nPriya: Hi both');
    expect(threadNews(before, items([msg(5), msg(6, { sender_id: null, kind: 'system', body: 'Priya left the chat.' })]))).toBe('Priya left the chat.');
    // The first message of an empty chat.
    expect(threadNews([], items([msg(1, { sender_id: 's', body: 'Hello' })]))).toBe('Sam: Hello');
    // My own message, an older page and a render with no change say nothing.
    expect(threadNews(before, items([msg(5), msg(6)]))).toBeNull();
    expect(threadNews(before, items([msg(3, { sender_id: 's' }), msg(4, { sender_id: 's' }), msg(5)]))).toBeNull();
    expect(threadNews(before, before)).toBeNull();
  });

  it('counts a pile of new messages and speaks the last', () => {
    const many = [2, 3, 4, 5].map((id) => msg(id, { sender_id: 's' }));
    expect(threadNews(items([msg(1)]), items([msg(1), ...many]))).toBe('4 new messages.\nSam: message 5');
  });

  it('says once that my message was not sent', () => {
    const waiting = items([msg(1)], [{ ...failed, status: 'pending' }]);
    const broken = items([msg(1)], [failed]);
    expect(threadNews(waiting, broken)).toBe('Your message was not sent.');
    expect(threadNews(broken, broken)).toBeNull();
  });

  it('builds the menu of a message: report is for what others wrote', () => {
    const [mine, theirs] = bubbles(items([msg(1, { sender_id: 's', body: 'See figma.com/a and www.example.com.' }), msg(2)]));
    expect(messageMenu(theirs!, NOW)).toEqual({
      title: 'Message from Sam',
      when: 'Today, 12:01 PM',
      text: 'See figma.com/a and www.example.com.',
      links: [
        { url: 'https://figma.com/a', host: 'figma.com' },
        { url: 'https://www.example.com', host: 'example.com' },
      ],
      profile: { label: "View Sam's profile", href: '/person/s' },
      reportId: 1,
    });
    expect(messageMenu(mine!, NOW)).toMatchObject({ title: 'Your message', links: [], profile: null, reportId: null });
    expect(messageMenu(bubbles(items([], [failed]))[0]!, NOW)).toMatchObject({ when: 'Not sent', reportId: null });
    expect(messageMenuLabel(theirs!)).toBe("Options for Sam's message");
    expect(messageMenuLabel(mine!)).toBe('Options for your message');
  });

  it('says what happened to a message that did not go, and offers only what can help', () => {
    expect(notSent(null)).toEqual({ line: 'Not sent.', fix: 'again' });
    expect(notSent('network')).toEqual({ line: 'Not sent.', fix: 'again' });
    expect(notSent('text_not_allowed').fix).toBe('edit');
    expect(notSent('text_not_allowed').line).not.toBe('Not sent.');
    expect(notSent('account_suspended').fix).toBeNull();
  });

  it('knows the newest message of somebody else', () => {
    expect(newestFromOthers(items([msg(1, { sender_id: 's' }), msg(4, { sender_id: 'p' }), msg(6)]))).toBe(4);
    expect(newestFromOthers(items([msg(1), msg(2, { sender_id: null, kind: 'system', body: 'Priya left the chat.' })]))).toBe(0);
  });

  it('knows the newest message to mark as read: also my ask that "I can help" brought here', () => {
    const newest = (...messages: Message[]) => newestToRead([...messages].reverse(), ME);
    expect(newest(msg(1, { sender_id: 's' }), msg(2))).toBe(1);
    expect(newest(msg(1, { sender_id: 's' }), msg(2, { kind: 'intro' }), msg(3))).toBe(2);
    expect(newest(msg(1), msg(2, { sender_id: null, kind: 'system', body: 'Priya left the chat.' }))).toBeUndefined();
  });
});
