// "Introductions you made", and the thank-you on both sides. Pure.
//
// The list is a memory: two faces, the day they were joined, and what people wrote to me. Only an
// introduction that opened is one. What waits is in the Inbox, and what closed was never made. It
// never says how many, or what became of the two.
import type { ChatListItem, MadeIntroduction, OpenThanks } from '@/lib/api.types';
import { THANKS_MAX } from '@/lib/contract/introduce';
import { shortDate, tidy } from '@/lib/format';

import { personVM, sentences } from '../inbox/model';
import { momentCopy, unread, type Moment } from '../inbox/moment/model';
import { pairNames } from './offerModel';

export const madeCopy = {
  title: 'Introductions you made',
  back: 'Back',
  introduce: 'Introduce two people',
  private: 'Only you see this list.',
  empty: {
    title: 'Who should meet?',
    body: 'Think of two people you have met who would get along. Write one line to each. When both say yes, a chat opens for the three of you.',
  },
  /** Fewer than two people met: nobody to introduce yet. */
  tooFew: {
    title: 'Who should meet?',
    body: 'Once you have met two people, you can introduce them to each other here.',
    action: 'Show my code',
  },
} as const;

type Face = { face: number | null; name: string };

export type MadeVM = {
  id: string;
  first: Face;
  second: Face;
  names: string;
  date: string;
  thanks: { key: string; by: string; text: string }[];
  accessibilityLabel: string;
};

const day = (m: MadeIntroduction) => m.opened_at ?? m.made_at;

/** Those that opened, the last one first. */
export const madeOnes = (list: readonly MadeIntroduction[]): MadeIntroduction[] =>
  list.filter((m) => m.status === 'opened').sort((a, b) => Date.parse(day(b)) - Date.parse(day(a)));

export function madeRows(list: readonly MadeIntroduction[], now: Date): MadeVM[] {
  return madeOnes(list).map((m) => {
    const [a = null, b = null] = m.people;
    const face = (p: MadeIntroduction['people'][number]): Face => ({ face: p?.avatar ?? null, name: p?.first_name ?? '' });
    const names = pairNames([a?.first_name ?? null, b?.first_name ?? null]);
    const date = shortDate(day(m), now);
    const thanks = m.thanks.map((t, i) => ({ key: `${m.id}:${i}`, by: t.person ? momentCopy.wrote(t.person.first_name) : 'They wrote', text: t.body }));
    return { id: m.id, first: face(a), second: face(b), names, date, thanks, accessibilityLabel: sentences([`You introduced ${names}`, date]) };
  });
}

type Chat = Pick<ChatListItem, 'id' | 'kind' | 'members' | 'last_message' | 'unread'>;
const directWith = (chats: readonly Chat[], id: string) => chats.find((c) => c.kind === 'direct' && c.members.some((p) => p.id === id));

/** Every thank-you I got, as its moment: it stands in our own chat, so it is news until I read that. */
export function thanksMoments(list: readonly MadeIntroduction[], chats: readonly Chat[]): Moment[] {
  return madeOnes(list).flatMap((m) =>
    m.thanks.flatMap((t): Moment[] => {
      const chat = t.person && directWith(chats, t.person.id);
      if (!t.person || !chat) return [];
      return [
        {
          key: `${chat.id}:${t.sent_at}`,
          chat: chat.id,
          at: t.sent_at,
          kind: 'thanked',
          title: `${t.person.first_name} wrote to you`,
          words: { text: t.body },
          line: `You introduced ${pairNames(m.people.map((p) => p?.first_name ?? null))}.`,
          action: momentCopy.open,
          first: 'me',
          second: personVM(t.person),
        },
      ];
    }),
  );
}

/**
 * Those that are news: in a chat I have not read, and not read before that chat got something newer
 * (`readAt`, when I last read it, where that is known). `ask`: a chat whose `readAt` decides.
 */
export function freshThanks(input: {
  list: readonly MadeIntroduction[];
  chats: readonly Chat[] | undefined;
  seen: readonly string[];
  readAt: (chat: string) => string | null | undefined;
}): { news: Moment[]; ask: string | null } {
  const { list, chats = [], seen, readAt } = input;
  const news: Moment[] = [];
  let ask: string | null = null;
  for (const m of unread(thanksMoments(list, chats), chats, seen)) {
    const sent = Date.parse(m.at ?? '');
    const last = chats.find((c) => c.id === m.chat)?.last_message;
    const read = last && Date.parse(last.created_at) > sent ? readAt(m.chat) : null;
    if (read === undefined) ask ??= m.chat;
    else if (!read || Date.parse(read) < sent) news.push(m);
  }
  return { news, ask };
}

/**
 * Something unread from somebody I introduced may be a thank-you that the list does not have yet.
 * Changes with each such message; '' when there is none.
 */
export function mayBeThanks(list: readonly MadeIntroduction[], chats: readonly Chat[]): string {
  const introduced = new Set(madeOnes(list).flatMap((m) => m.people.flatMap((p) => p?.id ?? [])));
  return chats
    .filter((c) => c.kind === 'direct' && c.unread && c.members.some((p) => introduced.has(p.id)))
    .map((c) => c.last_message?.id ?? '')
    .join();
}

export const MAX_THANKS = THANKS_MAX;

/** An introduction to say thank you for. `ask_now`: the app asked, so "Not now" ends the asking. */
export type Thankable = Pick<OpenThanks, 'conversation_id' | 'introducer' | 'other' | 'ask_now'>;

export function thankCopy({ introducer, other }: Pick<Thankable, 'introducer' | 'other'>) {
  const sam = introducer.first_name;
  return {
    /** The next step on Network. */
    step: other ? `${sam} introduced you to ${other.first_name}` : `${sam} introduced you to someone`,
    thank: `Thank ${sam}`,
    body: `It goes to your own chat with ${sam}.`,
    draft: other ? `Thank you for introducing me to ${other.first_name}.` : 'Thank you for the introduction.',
    fieldLabel: `Your message to ${sam}. Edit it freely.`,
    send: `Send to ${sam}`,
    /** At large text a long name would push the words out of sight. */
    sendShort: 'Send',
    /** The app asked: it does not ask again. */
    notNow: 'Not now',
    /** I opened it myself. */
    cancel: 'Cancel',
    sent: `Sent to ${sam}.`,
  };
}

export const canSendThanks = (text: string) => tidy(text).length > 0 && tidy(text).length <= MAX_THANKS;
