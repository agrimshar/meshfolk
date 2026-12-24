// The moment an introduction opens, and the moment somebody says they can help. Pure rules for
// who is told what, and when it is news.
import type { ChatListItem } from '@/lib/api.types';
import { routes } from '@/lib/routes';

import type { PersonVM, Req } from '../model';
import { personVM } from '../model';

export type Moment = {
  /** The chat that opened: one introduction, one key, on every phone. */
  key: string;
  /** introduced: for the two people. opened: for the one who introduced them. */
  kind: 'introduced' | 'opened' | 'helped';
  title: string;
  /** The two faces the thread joins. The first may be me. */
  first: PersonVM | 'me';
  second: PersonVM;
  /** I could not see the second one until now: the paper over the face opens. */
  covered?: boolean;
  href: string;
};

export const momentCopy = { open: 'Open chat' } as const;

/** Every yes in the list, as its moment for me. */
export function momentsOf(list: readonly Req[]): Moment[] {
  return list.flatMap((r): Moment[] => {
    const chat = r.conversation_id;
    if (r.role === 'mutual') {
      // "I can help" is my own doing: no news to me.
      return (r.targets ?? []).flatMap((t) =>
        t.status === 'accepted' && t.conversation_id
          ? [
              {
                key: t.conversation_id,
                kind: 'opened' as const,
                title: `${t.person.first_name} said yes. You introduced them.`,
                first: personVM(r.requester),
                second: personVM(t.person),
                href: routes.chat(t.conversation_id),
              },
            ]
          : [],
      );
    }
    if (r.status !== 'accepted' || !chat) return [];
    const base = { key: chat, first: 'me' as const, href: routes.chat(chat) };
    const mutual = r.mutual.first_name;
    // The same direct chat can hold several helps: the ask makes the difference.
    if (r.helped) return [{ ...base, key: `${chat}:${r.id}`, kind: 'helped', title: `${mutual} can help`, second: personVM(r.mutual) }];
    const other = r.role === 'requester' ? r.target : r.requester;
    if (!other) return [];
    return [{ ...base, kind: 'introduced', title: `${mutual} introduced you to ${other.first_name}`, second: personVM(other) }];
  });
}

/** An ask this phone has shown as open, so its yes is news here. */
export const openAsks = (list: readonly Req[]): string[] =>
  list.filter((r) => r.role !== 'target' && (r.status === 'waiting' || r.status === 'needs_answer')).map((r) => r.id);

/**
 * What is news to me now, the newest first, and never twice on one phone. A yes to an introduction
 * is news until its chat is opened, on any of my phones: the server knows. "Sam can help" comes in
 * a chat we may have had for long, so it is news where the ask was last seen open (`watched`).
 */
export function freshMoments(input: {
  list: readonly Req[];
  chats: readonly Pick<ChatListItem, 'id' | 'unread'>[] | undefined;
  seen: readonly string[];
  watched: readonly string[];
}): Moment[] {
  const { list, chats, seen, watched } = input;
  if (!chats) return [];
  return list.flatMap((r) =>
    momentsOf([r]).filter((m) => {
      if (seen.includes(m.key)) return false;
      const chat = chats.find((c) => m.href === routes.chat(c.id));
      return Boolean(chat && (m.kind === 'helped' ? watched.includes(r.id) : chat.unread));
    }),
  );
}
