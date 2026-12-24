// "Introductions you made", and the thank-you. Pure.
//
// The list is a memory, not a record of results: two faces, a day, and what people wrote to me. It
// never says how many, who has answered or what became of the two.
import type { MadeIntroduction, OpenThanks } from '@/lib/api.types';
import { THANKS_MAX } from '@/lib/contract/introduce';
import { shortDate, tidy } from '@/lib/format';

import { sentences } from '../inbox/model';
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
    action: 'Meet someone',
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

export function madeRows(list: readonly MadeIntroduction[], now: Date): MadeVM[] {
  return list.map((m) => {
    const [a = null, b = null] = m.people;
    const face = (p: MadeIntroduction['people'][number]): Face => ({ face: p?.avatar ?? null, name: p?.first_name ?? '' });
    const names = pairNames([a?.first_name ?? null, b?.first_name ?? null]);
    const date = shortDate(m.made_at, now);
    const thanks = m.thanks.map((t, i) => ({ key: `${m.id}:${i}`, by: t.person ? `${t.person.first_name} wrote` : 'They wrote', text: t.body }));
    return { id: m.id, first: face(a), second: face(b), names, date, thanks, accessibilityLabel: sentences([`You introduced ${names}`, date]) };
  });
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
    /** The app asked: it does not ask again. */
    notNow: 'Not now',
    /** I opened it myself. */
    cancel: 'Cancel',
    sent: `Sent to ${sam}.`,
  };
}

export const canSendThanks = (text: string) => tidy(text).length > 0 && tidy(text).length <= MAX_THANKS;
