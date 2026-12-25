import { describe, expect, it } from 'vitest';

import type { AskStatus, NetworkContact } from '@/lib/api.types';

import {
  askAgainAt,
  askButtonVM,
  askLimitLine,
  askPopupCopy,
  askState,
  fallbackIntroDraft,
  MAX_ASK,
  midSentence,
  nextAskChange,
  originOf,
  someoneToAsk,
  unsentFor,
  type AskTarget,
} from './askModel';

describe('the words of an ask', () => {
  it('says who reads it, and asks for the person or for someone they know', () => {
    expect(askPopupCopy('Sam')).toMatchObject({
      title: 'Ask Sam, or someone Sam knows',
      whoSees: 'Only Sam and the people Sam picks see this.',
      send: 'Send to Sam',
    });
  });
  it('drafts a plain request when AI is unavailable', () => {
    expect(fallbackIntroDraft('Someone who knows fundraising', 'Sam', [])).toBe(
      'Hi Sam, I am looking for someone who knows fundraising. Could you help, or do you know someone who can?',
    );
    // The name of a tag is a topic, however many words it has.
    expect(fallbackIntroDraft('Product design', 'Sam', ['branding', 'product-design'])).toBe(
      'Hi Sam, I am looking for someone who knows product design. Could you help, or do you know someone who can?',
    );
    expect(fallbackIntroDraft('Help with product design', 'Sam', [])).toMatch(/^Hi Sam, I am looking for help with product design\. Could/);
    expect(fallbackIntroDraft('help me move a piano', 'Sam', [])).toMatch(/^Hi Sam, help me move a piano\. Could/);
    expect(fallbackIntroDraft('A lawyer?', 'Sam', [])).toMatch(/^Hi Sam, a lawyer\? Could/);
    expect(fallbackIntroDraft('i need a lawyer', 'Sam', [])).toBe(
      'Hi Sam, I need a lawyer. Could you help, or do you know someone who can?',
    );
    // A profile ask leads with the ask, so the request row shows it (F23, F25).
    expect(fallbackIntroDraft('Who knows a good accountant?', 'Sam', [])).toBe(
      'Hi Sam, who knows a good accountant? Could you help, or do you know someone who can?',
    );
    // One word, and no tag to name (one unmet person alone holds it): the word is what I look for.
    expect(fallbackIntroDraft(' Fundraising ', 'Sam', [])).toBe(
      'Hi Sam, I am looking for someone who knows fundraising. Could you help, or do you know someone who can?',
    );
    // No words of mine yet: nothing is put in my mouth.
    expect(fallbackIntroDraft('', 'Sam', [])).toBe('');
  });
  it('never leaves out what I typed, whatever tags it matched', () => {
    expect(fallbackIntroDraft('Who can look over my seed deck before Friday?', 'Sam', ['fundraising', 'venture-capital', 'startups'])).toBe(
      'Hi Sam, who can look over my seed deck before Friday? Could you help, or do you know someone who can?',
    );
    expect(fallbackIntroDraft('ML hiring advice for a team of two', 'Dev', ['ml-hiring'])).toBe(
      'Hi Dev, ML hiring advice for a team of two. Could you help, or do you know someone who can?',
    );
    // So long that the greeting and the question would push it over what can be sent: the words stay.
    const long = `I need ${'a very patient person '.repeat(22)}`.trim();
    const draft = fallbackIntroDraft(long, 'Sam', ['patience']);
    expect(draft).toContain(long);
    expect(draft.length).toBeLessThanOrEqual(MAX_ASK);
    expect(fallbackIntroDraft('x y'.repeat(166), 'Sam', [])).toBe('x y'.repeat(166));
  });
});

describe('midSentence (a tag label inside the drafted request)', () => {
  it('lowercases a capitalised first word in any language', () => {
    expect(midSentence('Fundraising')).toBe('fundraising');
    expect(midSentence('Développement web')).toBe('développement web');
    expect(midSentence('Spanish')).toBe('Spanish');
    expect(midSentence('New York real estate')).toBe('New York real estate');
    expect(midSentence('Éducation')).toBe('éducation');
    expect(midSentence('E\u0301ducation')).toBe('e\u0301ducation');
    expect(midSentence('Ölförderung')).toBe('ölförderung');
    expect(midSentence('Дизайн')).toBe('дизайн');
    expect(midSentence('Σχεδιασμός')).toBe('σχεδιασμός');
    expect(midSentence('Web3')).toBe('web3');
  });

  it('keeps acronyms, mixed case and single letters', () => {
    for (const label of ['ML hiring', 'AI', 'iOS', 'PyTorch', 'UX research', 'A', 'É']) expect(midSentence(label)).toBe(label);
  });

  it('never cuts a letter outside the BMP in two', () => {
    // Deseret: capital 𐐔 (U+10414) lowercases to 𐐼 (U+1043C).
    expect(midSentence('𐐔𐐯𐑅𐐨𐑉𐐯𐐻')).toBe('𐐼𐐯𐑅𐐨𐑉𐐯𐐻');
  });

  it('gives a plain drafted request from accented tags', () => {
    expect(fallbackIntroDraft('', 'Sam', ['développement-web', 'café'])).toBe(
      'Hi Sam, I am looking for someone who knows développement web and café. Could you help, or do you know someone who can?',
    );
  });

  it('keeps combining marks in a drafted request', () => {
    expect(fallbackIntroDraft('', 'Sam', ['विकास', 'việt-nam', 'क्षेत्र'])).toBe(
      'Hi Sam, I am looking for someone who knows विकास, việt nam and क्षेत्र. Could you help, or do you know someone who can?',
    );
    expect(midSentence('İstanbul'.normalize('NFD'))).toBe('i̇stanbul'.normalize('NFD'));
  });
});

describe('Ask limits (fixes F24)', () => {
  // Saturday 5 December 2026, 15:00 UTC (tests run in UTC).
  const NOW = new Date('2026-12-05T15:00:00Z');
  const status = (over: Partial<AskStatus> = {}): AskStatus => ({
    open_count: 1,
    open_limit: 5,
    daily_count: 1,
    daily_limit: 10,
    daily_free_at: null,
    mutuals: [],
    ...over,
  });

  it('reads one person: ask, asked (an open request wins), cooldown, cooldown over', () => {
    expect(askState(undefined, 'sam', NOW)).toEqual({ kind: 'ask' });
    expect(askState(status(), 'sam', NOW)).toEqual({ kind: 'ask' });
    const open = status({ mutuals: [{ mutual_id: 'sam', open_request_id: 'r1', cooldown_until: '2026-12-05T21:40:00Z' }] });
    expect(askState(open, 'sam', NOW)).toEqual({ kind: 'asked', requestId: 'r1' });
    expect(askState(open, 'priya', NOW)).toEqual({ kind: 'ask' });
    const cool = status({ mutuals: [{ mutual_id: 'sam', open_request_id: null, cooldown_until: '2026-12-05T21:40:00Z' }] });
    expect(askState(cool, 'sam', NOW)).toEqual({ kind: 'cooldown', until: '2026-12-05T21:40:00Z' });
    expect(askState(cool, 'sam', new Date('2026-12-05T21:40:00Z'))).toEqual({ kind: 'ask' });
  });

  it('rounds the cooldown end up to the next whole minute, never down', () => {
    expect(askAgainAt('2026-12-05T21:40:00Z').toISOString()).toBe('2026-12-05T21:40:00.000Z');
    expect(askAgainAt('2026-12-05T21:39:30.512Z').toISOString()).toBe('2026-12-05T21:40:00.000Z');
    expect(askAgainAt('2026-12-05T21:40:00.001Z').toISOString()).toBe('2026-12-05T21:41:00.000Z');
  });

  it('labels the pill and the profile button', () => {
    expect(askButtonVM({ kind: 'ask' }, 'Sam', 'search', NOW)).toEqual({
      label: 'Ask Sam',
      accessibilityLabel: 'Ask Sam',
    });
    expect(askButtonVM({ kind: 'ask' }, 'Sam', 'profile', NOW).label).toBe('Ask Sam for help');
    expect(askButtonVM({ kind: 'asked', requestId: 'r1' }, 'Sam', 'profile', NOW)).toEqual({
      label: 'Asked, waiting',
      accessibilityLabel: 'Asked, waiting for Sam',
    });
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-05T21:40:00Z' }, 'Sam', 'search', NOW)).toEqual({
      label: 'Ask again at 9:40 PM',
      accessibilityLabel: 'Ask Sam again at 9:40 PM',
    });
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-06T02:40:00Z' }, 'Sam', 'profile', NOW)).toMatchObject({
      label: 'Ask again tomorrow at 2:40 AM',
      accessibilityLabel: 'Ask Sam again tomorrow at 2:40 AM',
    });
    // The server's cooldown ends mid-minute: show the next whole minute, never one that would still be refused.
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-05T21:39:30.512Z' }, 'Sam', 'search', NOW).label).toBe('Ask again at 9:40 PM');
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-05T21:59:01Z' }, 'Sam', 'search', NOW).accessibilityLabel).toBe(
      'Ask Sam again at 10:00 PM',
    );
  });

  it('holds Send at a total limit, open requests first (the server checks them first)', () => {
    expect(askLimitLine(undefined, NOW)).toBeNull();
    expect(askLimitLine(status({ open_count: 4, daily_count: 9 }), NOW)).toBeNull();
    expect(askLimitLine(status({ open_count: 5 }), NOW)).toBe("You're waiting on 5 asks. Stop waiting on one to ask again.");
    const daily = status({ daily_count: 10, daily_free_at: '2026-12-06T09:00:00Z' });
    expect(askLimitLine(daily, NOW)).toBe("You've reached today's limit. Try again tomorrow.");
    expect(askLimitLine(daily, new Date('2026-12-06T09:00:00Z'))).toBeNull();
    expect(askLimitLine(status({ open_count: 5, daily_count: 10 }), NOW)).toBe(
      "You're waiting on 5 asks. Stop waiting on one to ask again.",
    );
  });

  it('knows whether there is anybody to ask right now', () => {
    const person = (id: string, kind: 'met' | 'introduced' = 'met') => ({ id, kind }) as NetworkContact;
    const held = status({ mutuals: [{ mutual_id: 'sam', open_request_id: 'r1', cooldown_until: null }, { mutual_id: 'dev', open_request_id: null, cooldown_until: '2026-12-05T21:40:00Z' }] });
    expect(someoneToAsk([person('sam'), person('dev')], held, NOW)).toBe(false);
    expect(someoneToAsk([person('sam'), person('dev'), person('jia', 'introduced')], held, NOW)).toBe(false);
    expect(someoneToAsk([person('sam'), person('priya')], held, NOW)).toBe(true);
    expect(someoneToAsk([person('sam'), person('dev')], held, new Date('2026-12-05T21:40:00Z'))).toBe(true);
    // Before the status is there: nothing says no.
    expect(someoneToAsk([person('sam')], undefined, NOW)).toBe(true);
    expect(someoneToAsk([person('priya')], status({ open_count: 5 }), NOW)).toBe(false);
  });

  it('knows when the status changes by itself', () => {
    expect(nextAskChange(undefined, NOW)).toBeNull();
    expect(nextAskChange(status(), NOW)).toBeNull();
    const s = status({
      daily_free_at: '2026-12-06T09:00:00Z',
      mutuals: [
        { mutual_id: 'sam', open_request_id: 'r1', cooldown_until: '2026-12-05T21:40:00Z' },
        { mutual_id: 'dev', open_request_id: null, cooldown_until: '2026-12-05T14:00:00Z' },
      ],
    });
    expect(nextAskChange(s, NOW)).toBe(Date.parse('2026-12-05T21:40:00Z'));
  });
});

const asked = { id: 's', firstName: 'Sam', face: 1 };
const page: AskTarget = { mutual: asked, count: null, ask: '', tags: [] };
const searched: AskTarget = { mutual: asked, count: 2, ask: 'Fundraising', tags: ['fundraising'] };
const other: AskTarget = { ...searched, ask: 'Design', tags: ['design'] };

describe('unsentFor', () => {
  it('has what I typed for this person when the same ask is opened again', () => {
    const all = { s: { from: originOf(searched), text: 'Hi Sam, two words' } };
    // The tags may have grown since.
    expect(unsentFor(all, { ...searched, tags: ['fundraising', 'venture-capital'] })).toBe('Hi Sam, two words');
    expect(unsentFor(all, { ...searched, mutual: { ...asked, id: 'd' } })).toBeNull();
  });
  it('keeps them from another ask, which has words of its own', () => {
    const all = { s: { from: originOf(searched), text: 'Hi Sam, two words' } };
    expect(unsentFor(all, other)).toBeNull();
    expect(unsentFor(all, { ...page, message: 'Someone who can cook' })).toBeNull();
  });
  it('has them on their page, where there is nothing else to show', () => {
    expect(unsentFor({ s: { from: originOf(searched), text: 'Hi Sam, two words' } }, page)).toBe('Hi Sam, two words');
    expect(unsentFor({ s: { from: originOf(page), text: '' } }, page)).toBe('');
  });
});
