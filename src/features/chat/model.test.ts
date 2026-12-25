import { describe, expect, it } from 'vitest';

import type { ChatDetail, ChatMember } from '@/lib/api.types';

import {
  blockApartBody,
  blockHereBody,
  blockedHereLine,
  chatCopy,
  chatHeader,
  chatPeople,
  chatTitle,
  deleteChatCopy,
  directMenu,
  firstHelloLine,
  focusMember,
  goneLine,
  groupMenu,
  introSubtitle,
  memberHref,
  personMenu,
} from './model';

const NOW = new Date('2026-12-05T15:00:00Z');

const member = (over: Partial<ChatMember> & Pick<ChatMember, 'id' | 'first_name' | 'role'>): ChatMember => ({
  avatar: 1,
  joined_at: '2026-12-05T12:00:00Z',
  left_at: null,
  read_at: null,
  kind: null,
  introduced_by_name: null,
  ...over,
});

describe('chat words', () => {
  const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', avatar: 1 });
  const agrim = member({ id: 'a', first_name: 'Agrim', role: 'requester', avatar: 0 });

  it('titles a group with the introduced person first and the introducer last', () => {
    const detail: ChatDetail = {
      id: 'c',
      kind: 'intro',
      created_at: '2026-12-05T12:00:00Z',
      can_send: true,
      me: { role: 'target', read_at: null, muted: false, left_at: null },
      members: [sam, agrim],
    };
    expect(chatHeader(detail, { empty: false })).toEqual({
      title: 'Agrim and Sam',
      subtitle: 'Intro by Sam, 3 people',
      faces: [0, 1],
    });
    expect(focusMember(detail)?.first_name).toBe('Agrim');
    expect(groupMenu(agrim, { muted: false })).toEqual({
      title: 'Group chat',
      people: 'People in this chat',
      mute: { label: 'Mute', sub: 'No notifications from this chat. Nobody is told.' },
      report: { label: 'Report Agrim', sub: 'Only the meshfolk team sees a report.' },
      block: { label: 'Block Agrim', sub: "You won't see each other's messages from now on." },
      leave: { label: 'Leave chat', sub: "The others see that you left. You can't rejoin." },
      cancelLabel: 'Cancel',
    });
    expect(groupMenu(agrim, { muted: true }).mute.label).toBe('Unmute');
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
      can_send: true,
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
      can_send: false,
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
      can_send: true,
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
});

describe('fixes F14 and F20: chat menus, people, links', () => {
  const sam = member({ id: 's', first_name: 'Sam', role: 'introducer', avatar: 1, kind: 'met' });
  const priya = member({ id: 'p', first_name: 'Priya', role: 'target', avatar: 2, kind: 'introduced', introduced_by_name: 'Sam' });

  it('links a member to the right profile, or nowhere when not connected', () => {
    expect(memberHref({ id: 's', kind: 'met' })).toBe('/person/s');
    expect(memberHref({ id: 'p', kind: 'introduced' })).toBe('/intro/p');
    expect(memberHref({ id: 'x', kind: null })).toBeNull();
  });

  it('lists the people in a group chat in header order, without members who left', () => {
    const gone = member({ id: 'g', first_name: 'Gil', role: 'member', left_at: '2026-12-05T13:00:00Z', kind: 'met' });
    const removed = member({ id: 'r', first_name: 'Rae', role: 'member', kind: null });
    expect(chatPeople([sam, priya, gone, removed])).toEqual([
      {
        id: 'p',
        firstName: 'Priya',
        face: 2,
        weakTie: true,
        subtitle: 'Introduced by Sam',
        href: '/intro/p',
        accessibilityLabel: 'Priya. Introduced by Sam',
      },
      { id: 'r', firstName: 'Rae', face: 1, weakTie: false, subtitle: 'Not connected', href: null, accessibilityLabel: 'Rae. Not connected' },
      { id: 's', firstName: 'Sam', face: 1, weakTie: false, subtitle: 'Met in person', href: '/person/s', accessibilityLabel: 'Sam. Met in person' },
    ]);
    expect(chatCopy.people.title).toBe('People in this chat');
  });

  it('names nobody in "Introduced" when the introducer deleted their account', () => {
    const orphan = member({ id: 'p', first_name: 'Priya', role: 'target', kind: 'introduced', introduced_by_name: null });
    expect(chatPeople([orphan])[0]).toMatchObject({ subtitle: 'Introduced', href: '/intro/p', weakTie: true });
  });

  it('builds the direct chat menu in the handoff order', () => {
    const m = directMenu({ first_name: 'Sam' }, false, true);
    expect(m).toEqual({
      title: 'Sam',
      viewProfileLabel: "View Sam's profile",
      mute: { label: 'Mute', sub: 'No notifications from this chat. Nobody is told.' },
      remove: { label: 'Remove from network', sub: 'Quietly, without blocking.' },
      report: { label: 'Report Sam', sub: 'Only the meshfolk team sees a report.' },
      block: { label: 'Block Sam', sub: "Sam leaves your network and can't reach you." },
      deleteLabel: 'Delete chat',
      cancelLabel: 'Cancel',
    });
    expect(directMenu({ first_name: 'Sam' }, true, true).mute.label).toBe('Unmute');
  });

  it('offers no View profile and no Remove when they are not in my network', () => {
    const m = directMenu({ first_name: 'Sam' }, false, false);
    expect(m.viewProfileLabel).toBeNull();
    expect(m.remove).toBeNull();
    // Nor does Sam leave a network they are not in.
    expect(m.block).toEqual({ label: 'Block Sam', sub: "Sam can't reach you." });
    expect(blockApartBody('Sam')).not.toContain('network');
    // They cannot ask me anything, not only for an introduction.
    for (const body of [blockApartBody('Sam'), blockHereBody('Sam')]) expect(body).toContain('ask you for help');
  });

  it('offers Block once, for anybody in a group chat, and says what it does to somebody in my network', () => {
    expect(groupMenu(priya, { muted: false }).block?.sub).toBe("Priya leaves your network and can't reach you.");
    expect(groupMenu(priya, { muted: false, blocked: true }).block).toBeNull();
    expect(groupMenu(priya, { muted: false, alone: true }).people).toBeNull();
    expect(personMenu({ first_name: 'Xan', kind: null }, false)).toEqual({
      title: 'Xan',
      line: "You're not connected.",
      report: { label: 'Report Xan', sub: 'Only the meshfolk team sees a report.' },
      block: { label: 'Block Xan', sub: "You won't see each other's messages from now on." },
      cancelLabel: 'Cancel',
    });
    expect(personMenu({ first_name: 'Xan', kind: null }, true)).toMatchObject({ line: 'Blocked', block: null });
    expect(chatPeople([priya], ['p'])[0]).toMatchObject({ subtitle: 'Blocked', accessibilityLabel: 'Priya. Blocked' });
    expect(blockedHereLine('Xan')).toBe("Blocked Xan. You won't see each other's messages from now on.");
  });

  it('says calmly what is left of a chat whose other person is gone', () => {
    expect(goneLine({ kind: 'direct', members: [sam] })).toBe("Your chat with Sam is gone. New messages can't be sent there.");
    expect(goneLine({ kind: 'intro', members: [sam, priya] })).toBe('This chat is gone. Nobody else is in it any more.');
  });

  it('has the Delete chat confirm and the not-connected line word for word', () => {
    expect(deleteChatCopy('Sam')).toEqual({
      title: 'Delete this chat?',
      body: "Messages are removed for you only. Sam isn't told.",
      confirm: 'Delete',
      cancel: 'Cancel',
    });
    expect(chatCopy.notConnected).toBe("You're not connected. Scan each other's code in person to connect again.");
  });
});
