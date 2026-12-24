import { describe, expect, it } from 'vitest';

import type { InboxIntroduction } from '@/lib/api.types';

import type { PendingAnswers } from '../inbox/model';
import { freshOfferMoments, notNowCopy, offerCopy, offerNeedsAnswer, offerSections, pairNames, wordsVariant } from './offerModel';

const now = new Date(2026, 11, 7, 10, 0);
const closes_at = new Date(2026, 11, 10, 10, 0).toISOString();
const sam = { id: 'sam', first_name: 'Sam', avatar: 1 };
const ben = { id: 'ben', first_name: 'Ben', avatar: 2 };
const maya = { id: 'maya', first_name: 'Maya', avatar: 3 };

const offer = (over: Partial<InboxIntroduction> = {}): InboxIntroduction => ({
  id: 'o',
  role: 'introduced',
  status: 'needs_answer',
  introducer: sam,
  people: null,
  note: 'You both restore old bikes',
  other: null,
  answer: null,
  made_at: new Date(2026, 11, 3, 10, 0).toISOString(),
  closes_at,
  opened_at: null,
  conversation_id: null,
  ...over,
});
const made = (over: Partial<InboxIntroduction> = {}) =>
  offer({ id: 'm', role: 'introducer', status: 'waiting', note: null, people: [{ person: ben, note: 'n' }, { person: maya, note: 'n' }], ...over });
const pending = (id: string, kind: 'accept' | 'ignore'): PendingAnswers => new Map([[id, { kind, people: [] }]]);

describe('the Inbox', () => {
  it('shows what Sam wrote, and nothing about the other', () => {
    const { offers } = offerSections([offer()], { now });
    expect(offers).toMatchObject([
      { title: 'Sam thinks you should meet someone', note: 'You both restore old bikes', answerBy: 'Answer by Thursday', sending: false, queued: null },
    ]);
  });

  it('counts an answer the moment it is given', () => {
    expect(offerSections([offer()], { now, pending: pending('o', 'ignore') }).empty).toBe(true);
    expect(offerSections([offer()], { now, pending: pending('o', 'accept') }).offers[0]).toMatchObject({ sending: true, queued: null });
    expect(offerSections([offer()], { now, pending: pending('o', 'accept'), online: false }).offers[0].queued).toMatch(/^Saved/);
    expect(offerNeedsAnswer([offer()])).toBe(true);
    expect(offerNeedsAnswer([offer()], pending('o', 'accept'))).toBe(false);
    expect(offerNeedsAnswer([made(), offer({ status: 'waiting', answer: 'yes' })])).toBe(false);
  });

  it('says how the others stand, the same for everyone once closed', () => {
    const s = offerSections(
      [offer({ status: 'waiting', answer: 'yes' }), offer({ id: 'c', status: 'closed', answer: 'yes' }), offer({ id: 'n', status: 'closed', answer: 'no' }), made(), made({ id: 'mc', status: 'closed' })],
      { now },
    );
    expect(s.toMeet.map((r) => [r.title, r.line])).toEqual([
      ['Through Sam', "You're up for it. Closes Thursday."],
      ['Through Sam', 'Closed'],
    ]);
    expect(s.made.map((r) => [r.title, r.line])).toEqual([
      ['Ben and Maya', 'Waiting. Closes Thursday.'],
      ['Ben and Maya', 'Closed'],
    ]);
    expect(s.made[0].accessibilityLabel).toBe('Ben and Maya. Waiting. Closes Thursday.');
  });

  it('leaves one that opened to its chat', () => {
    expect(offerSections([offer({ status: 'opened', other: maya, conversation_id: 'c' })], { now }).empty).toBe(true);
  });

  it('names whoever is still there', () => {
    expect(pairNames(['Ben', 'Maya'])).toBe('Ben and Maya');
    expect(pairNames([null, 'Maya'])).toBe('Maya and someone');
  });

  it('asks once before a no, with the word of its button', () => {
    expect(notNowCopy('Sam', closes_at, now)).toMatchObject({
      title: 'Say not now to meeting someone?',
      body: "Nobody is told. For Sam it simply closes on Thursday. You can't change this later.",
      confirm: offerCopy.no,
      cancel: 'Go back',
    });
  });
});

describe('the moment it opens', () => {
  const opened = { status: 'opened' as const, conversation_id: 'c', opened_at: now.toISOString() };
  const chats = [{ id: 'c', unread: true }];

  it('uncovers the other one, and tells Sam', () => {
    expect(freshOfferMoments({ list: [offer({ ...opened, other: maya })], chats, seen: [] })).toMatchObject([
      {
        key: 'c',
        chat: 'c',
        kind: 'introduced',
        title: 'Sam introduced you to Maya',
        first: 'me',
        second: { firstName: 'Maya' },
        by: { firstName: 'Sam' },
        covered: true,
        words: { by: 'Sam wrote', text: 'You both restore old bikes' },
        action: 'Say hello to Maya',
      },
    ]);
    const [forSam] = freshOfferMoments({ list: [made(opened)], chats, seen: [] });
    expect(forSam).toMatchObject({ title: 'Ben and Maya both said yes', line: 'You introduced them.', by: 'me' });
    expect(forSam.covered).toBeUndefined();
  });

  it('is news once', () => {
    const list = [offer({ ...opened, other: maya })];
    expect(freshOfferMoments({ list, chats, seen: ['c'] })).toEqual([]);
    expect(freshOfferMoments({ list, chats: [{ id: 'c', unread: false }], seen: [] })).toEqual([]);
    expect(freshOfferMoments({ list, chats: undefined, seen: [] })).toEqual([]);
    expect(freshOfferMoments({ list: [offer()], chats, seen: [] })).toEqual([]);
  });
});

describe('their words on the card', () => {
  it('are its largest text, and step down before they fill a small phone', () => {
    expect(wordsVariant('You both restore old bikes')).toBe('popupTitle');
    expect(wordsVariant('a'.repeat(91))).toBe('sectionHead');
    expect(wordsVariant('a'.repeat(500))).toBe('body');
  });
});
