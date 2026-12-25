// What is told once, over the tabs: an introduction opened, somebody can help, somebody I introduced
// thanks me. Pure rules for who is told what, and when it is news.
//
// Once for each account, as far as the server can know: news is in a chat that I have not read, and
// showing it reads that chat when it holds nothing but the introducer's own words (tellsAll). This
// phone remembers what it has shown as well (store.ts).
import type { ChatListItem, Person } from '@/lib/api.types';

import type { PersonVM, Req } from '../model';
import { personVM } from '../model';

export type Moment = {
  /** One introduction, one key, on every phone: its chat, and more where a chat can hold several. */
  key: string;
  /**
   * introduced: for the two people. opened: for the one who introduced them. helped: for the one who
   * asked. thanked: for the one who introduced, when one of the two says thank you.
   */
  kind: 'introduced' | 'opened' | 'helped' | 'thanked';
  title: string;
  /** Under the title, or under the words. */
  line?: string;
  /** Somebody's own words, and whose they are, where the title does not say it: "Sam wrote". */
  words?: { by?: string; text: string };
  /** The filled button. It opens `chat`. `actionShort`: without the name, where that would fill the popup. */
  action: string;
  actionShort?: string;
  /** The faces in the picture. The thread joins the first two; `by` brought them together. */
  first: PersonVM | 'me';
  second: PersonVM;
  by?: PersonVM | 'me';
  /** I could not see the second one until now: the paper over the face opens. */
  covered?: boolean;
  chat: string;
  /** thanked: when the message in it was sent. */
  at?: string;
};

export const momentCopy = {
  open: 'Open chat',
  hello: (name: string) => `Say hello to ${name}`,
  helloShort: 'Say hello',
  /** Over the introducer's line. After an ask it was written to the other one, and I read it too. */
  wrote: (name: string, to?: string) => (to ? `${name} wrote to ${to}` : `${name} wrote`),
  youIntroduced: 'You introduced them.',
} as const;

/** For one of the two: who introduced me to whom, and with which words. */
export function introducedMoment(m: { chat: string; introducer: Person; other: Person; words: { text: string; to?: string } | null; covered: boolean }): Moment {
  const [sam, name] = [m.introducer.first_name, m.other.first_name];
  return {
    key: m.chat,
    chat: m.chat,
    kind: 'introduced',
    title: `${sam} introduced you to ${name}`,
    ...(m.words ? { words: { by: momentCopy.wrote(sam, m.words.to), text: m.words.text } } : null),
    action: momentCopy.hello(name),
    actionShort: momentCopy.helloShort,
    first: 'me',
    second: personVM(m.other),
    by: personVM(m.introducer),
    covered: m.covered,
  };
}

/** For the one who introduced them. */
export function openedMoment(m: { chat: string; title: string; first: Person; second: Person }): Moment {
  return {
    key: m.chat,
    chat: m.chat,
    kind: 'opened',
    title: m.title,
    line: momentCopy.youIntroduced,
    action: momentCopy.open,
    first: personVM(m.first),
    second: personVM(m.second),
    by: 'me',
  };
}

/** Every yes in the list, as its moment for me. */
export function momentsOf(list: readonly Req[]): Moment[] {
  return list.flatMap((r): Moment[] => {
    const chat = r.conversation_id;
    if (r.role === 'mutual') {
      // "I can help" is my own doing: no news to me.
      return (r.targets ?? []).flatMap((t) =>
        t.status === 'accepted' && t.conversation_id
          ? [openedMoment({ chat: t.conversation_id, title: `${t.person.first_name} said yes`, first: r.requester, second: t.person })]
          : [],
      );
    }
    if (r.status !== 'accepted' || !chat) return [];
    // The same direct chat can hold several helps: the ask makes the difference.
    if (r.helped) {
      const title = `${r.mutual.first_name} can help`;
      return [{ key: `${chat}:${r.id}`, chat, kind: 'helped', title, action: momentCopy.open, first: 'me', second: personVM(r.mutual) }];
    }
    const asked = r.role === 'requester';
    const other = asked ? r.target : r.requester;
    if (!other) return [];
    // The note was written to the person asked. Who asked learns only now who that is.
    const words = r.vouch_note ? { text: r.vouch_note, to: asked ? other.first_name : undefined } : null;
    return [introducedMoment({ chat, introducer: r.mutual, other, words, covered: asked })];
  });
}

/** An ask this phone has shown as open, so its yes is news here. */
export const openAsks = (list: readonly Req[]): string[] =>
  list.filter((r) => r.role !== 'target' && (r.status === 'waiting' || r.status === 'needs_answer')).map((r) => r.id);

/** What the moments read of the Chats list. */
export type MomentChat = Pick<ChatListItem, 'id' | 'unread'> & { last_message?: Pick<NonNullable<ChatListItem['last_message']>, 'kind' | 'created_at'> | null };

/**
 * What is news to me now, the newest first, and never twice on one phone. It is news while its chat
 * is not read, on any of my phones: the server knows. "Sam can help" comes in a chat we may have had
 * for long, so there the ask must also have been seen open here (`watched`).
 */
export function freshMoments(input: { list: readonly Req[]; chats: readonly MomentChat[] | undefined; seen: readonly string[]; watched: readonly string[] }): Moment[] {
  const { list, chats, seen, watched } = input;
  return list.flatMap((r) => unread(momentsOf([r]), chats, seen).filter((m) => m.kind !== 'helped' || watched.includes(r.id)));
}

/** Those whose chat I have not read, and that this phone has not shown. */
export function unread(moments: readonly Moment[], chats: readonly MomentChat[] | undefined, seen: readonly string[]): Moment[] {
  return moments.filter((m) => !seen.includes(m.key) && chats?.some((c) => c.id === m.chat && c.unread));
}

/**
 * Showing it leaves nothing in the chat to read: the newest message is the introduction itself, or
 * the thank-you whose words the popup holds. Then the chat counts as read, so no other phone tells it again.
 */
export function tellsAll(m: Moment, chats: readonly MomentChat[] | undefined): boolean {
  const last = chats?.find((c) => c.id === m.chat)?.last_message;
  return Boolean(last && (m.kind === 'thanked' ? Date.parse(last.created_at) <= Date.parse(m.at ?? '') : last.kind === 'intro'));
}
