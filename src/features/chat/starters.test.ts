import { describe, expect, it } from 'vitest';

import { firstHello, helpStarters, introStarters, isWave, openersFor, waveTo } from './starters';

const ME = 'me';
type Input = Parameters<typeof introStarters>[0];

const member = (id: string, first_name: string, role: 'requester' | 'target' | 'introducer', left_at: string | null = null) =>
  ({ id, first_name, role, left_at, avatar: 0, joined_at: '', read_at: null, kind: null, introduced_by_name: null }) as const;

const detail = (role: 'requester' | 'target' | 'introducer', others: Input['detail']['members']): Input['detail'] => ({
  me: { role, read_at: null, muted: false, left_at: null },
  members: others,
});

const sam = member('s', 'Sam', 'introducer');
const priya = member('p', 'Priya', 'target');
const agrim = member('a', 'Agrim', 'requester');
const system = { kind: 'system', sender_id: null, body: 'Sam introduced you.' } as const;
const intro = { kind: 'intro', sender_id: 's', body: 'Priya, meet Agrim.' } as const;
const text = (sender_id: string, body: string) => ({ kind: 'text', sender_id, body }) as const;
const ask = { tags: ['fundraising', 'pitch decks'] };

describe('openers in an introduction chat', () => {
  it('start from what was asked, one for each side', () => {
    expect(openersFor({ role: 'requester', name: 'Priya', introducer: 'Sam', ask })).toEqual([
      'Hi Priya, could I ask you about fundraising?',
      'Do you have time for a short call this week?',
    ]);
    expect(openersFor({ role: 'target', name: 'Agrim', introducer: 'Sam', ask })[0]).toBe('Hi Agrim, what would you like to know about fundraising?');
  });

  it('keep the letters of an abbreviation', () => {
    expect(openersFor({ role: 'requester', name: 'Priya', introducer: 'Sam', ask: { tags: ['ai'] } })[0]).toBe('Hi Priya, could I ask you about AI?');
  });

  it('do without a topic, and without an ask', () => {
    expect(openersFor({ role: 'requester', name: 'Priya', introducer: 'Sam', ask: { tags: [] } })[0]).toBe('Hi Priya, can I tell you what I am looking for?');
    expect(openersFor({ role: 'target', name: 'Agrim', introducer: 'Sam', ask: null })[0]).toBe('Hi Agrim, how do you know Sam?');
    expect(openersFor({ role: 'target', name: 'Agrim', introducer: undefined, ask: null })[0]).toBe('Hi Agrim, good to meet you here.');
  });
});

describe('introStarters', () => {
  const asRequester = (messages: Input['messages'], members = [sam, priya]) =>
    introStarters({ detail: detail('requester', members), messages, myId: ME, ask });

  it('offers openers and a wave while neither of us has written', () => {
    expect(asRequester([system, intro])).toMatchObject({ wave: { label: 'Wave to Priya', text: '👋 Hi Priya' } });
    expect(asRequester([system, intro])?.openers).toHaveLength(2);
    // The introducer may write as much as they like.
    expect(asRequester([system, intro, text('s', 'Have fun, you two.')])?.openers).toHaveLength(2);
  });

  it('offers a wave back, and nothing once there is something to answer', () => {
    expect(asRequester([system, text('p', '👋 Hi Agrim')])).toEqual({ openers: [], wave: waveTo('Priya') });
    expect(asRequester([system, text('p', '👋 Hi Agrim'), text('p', 'What are you building?')])).toBeNull();
    expect(asRequester([system, text('p', 'Hello')])).toBeNull();
  });

  it('stops once I have written, so there is one wave at a time', () => {
    expect(asRequester([system, text(ME, '👋 Hi Priya')])).toBeNull();
  });

  it('is not for the introducer, nor when the other person left or is gone', () => {
    expect(introStarters({ detail: detail('introducer', [agrim, priya]), messages: [], myId: ME, ask })).toBeNull();
    expect(asRequester([], [sam, member('p', 'Priya', 'target', '2026-12-05T12:00:00Z')])).toBeNull();
    expect(asRequester([], [sam])).toBeNull();
  });
});

it('offers both sides something to say while an ask stands alone in a direct chat', () => {
  const ask = { kind: 'intro', sender_id: 'a', body: 'Hi Sam, could you help me with my pitch?' } as const;
  expect(helpStarters([ask, text('a', 'an older message')], ME)?.openers[0]).toBe('Happy to help. When could we talk?');
  expect(helpStarters([ask], 'a')).toEqual({ openers: [expect.stringMatching(/^Thank you\./), expect.stringMatching(/^Thank you\./)], wave: null });
  expect(helpStarters([text('s', 'Call me on Friday.'), ask], 'a')).toBeNull();
  expect(helpStarters([], ME)).toBeNull();
});

describe('the first hello in a direct chat', () => {
  const now = new Date('2026-12-05T15:00:00Z');

  it('fills the composer for somebody I have just met (frame 18), and offers a wave to anybody else', () => {
    const met = (connected_at: string) => firstHello('Priya', { kind: 'met', connected_at }, now);
    expect(met('2026-12-05T14:59:00Z')).toEqual({ prefill: 'Hi Priya, great to meet you!', wave: null });
    expect(met('2026-10-01T10:00:00Z')).toEqual({ prefill: '', wave: waveTo('Priya') });
    expect(firstHello('Priya', { kind: 'introduced', connected_at: '2026-12-05T14:59:00Z' }, now).prefill).toBe('');
    expect(firstHello('Priya', undefined, now).wave).toEqual(waveTo('Priya'));
  });
});

it('knows a wave when it sees one', () => {
  expect(isWave('👋 Hi Priya')).toBe(true);
  expect(isWave('Hi 👋')).toBe(false);
});
