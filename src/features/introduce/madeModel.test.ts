import { describe, expect, it } from 'vitest';

import type { MadeIntroduction, OpenThanks } from '@/lib/api.types';

import { canSendThanks, madeCopy, madeRows, thankCopy } from './madeModel';

const now = new Date(2026, 11, 7, 10, 0);
const sam = { id: 'sam', first_name: 'Sam', avatar: 1 };
const ben = { id: 'ben', first_name: 'Ben', avatar: 2 };
const maya = { id: 'maya', first_name: 'Maya', avatar: 3 };
const made = (over: Partial<MadeIntroduction> = {}): MadeIntroduction => ({
  id: 'i',
  people: [ben, maya],
  made_at: new Date(2026, 10, 12, 10, 0).toISOString(),
  closes_at: new Date(2026, 10, 19, 10, 0).toISOString(),
  opened_at: null,
  status: 'closed',
  conversation_id: null,
  thanks: [],
  ...over,
});

describe('introductions I made', () => {
  it('is two faces, a day and the thanks', () => {
    const [row] = madeRows([made({ status: 'opened', thanks: [{ person: ben, body: 'We are building a tandem.', sent_at: now.toISOString() }] })], now);
    expect(row).toMatchObject({
      first: { face: 2, name: 'Ben' },
      names: 'Ben and Maya',
      date: 'Nov 12',
      thanks: [{ by: 'Ben wrote', text: 'We are building a tandem.' }],
      accessibilityLabel: 'You introduced Ben and Maya. Nov 12',
    });
  });

  it('reads the same whatever came of it', () => {
    const [closed, waiting, opened] = madeRows([made(), made({ status: 'waiting' }), made({ status: 'opened' })], now);
    expect(waiting).toEqual(closed);
    expect(opened).toEqual(closed);
    expect(JSON.stringify([closed, madeCopy])).not.toMatch(/waiting|closed|reply|yet|\d+ (introductions|people)/i);
  });

  it('keeps the place of someone who left', () => {
    expect(madeRows([made({ people: [null, maya] })], now)[0]).toMatchObject({ first: { face: null, name: '' }, names: 'Maya and someone' });
  });
});

describe('the thank-you', () => {
  const open = (over: Partial<OpenThanks> = {}): OpenThanks => ({ conversation_id: 'c', introducer: sam, other: maya, opened_at: now.toISOString(), ask_now: false, ...over });

  it('starts with words that are true', () => {
    expect(thankCopy(open())).toMatchObject({ thank: 'Thank Sam', draft: 'Thank you for introducing me to Maya.', send: 'Send to Sam' });
    expect(thankCopy(open({ other: null })).draft).toBe('Thank you for the introduction.');
  });

  it('needs words', () => {
    expect(canSendThanks('  ')).toBe(false);
    expect(canSendThanks('Thank you')).toBe(true);
    expect(canSendThanks('x'.repeat(2001))).toBe(false);
  });
});
