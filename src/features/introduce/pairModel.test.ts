import { describe, expect, it } from 'vitest';

import type { InboxIntroduction, NetworkContact } from '@/lib/api.types';

import { canIntroduce, lineError, namesTheOther, pairKey, partnerSections, startedAt, waitingWith } from './pairModel';

const now = new Date(2026, 11, 7, 10, 0);
const contact = (id: string, first_name: string, over: Partial<NetworkContact> = {}): NetworkContact => ({
  id,
  first_name,
  avatar: 1,
  tags: [],
  last_active_at: '2026-12-01T10:00:00Z',
  closeness_rank: null,
  connected_at: '2026-11-01T10:00:00Z',
  introduced_by_name: null,
  kind: 'met',
  note: null,
  ...over,
});
const ben = contact('ben', 'Ben', { tags: ['old-bikes'] });
const maya = contact('maya', 'Maya', { note: 'Rebuilds a 1974 Peugeot' });
const priya = contact('priya', 'Priya', { kind: 'introduced', introduced_by_name: 'Sam' });
const network = [ben, maya, priya];

const made = (over: Partial<InboxIntroduction> = {}): InboxIntroduction => ({
  id: 'i',
  role: 'introducer',
  status: 'waiting',
  introducer: { id: 'me', first_name: 'Sam', avatar: 1 },
  people: [
    { person: { id: 'ben', first_name: 'Ben', avatar: 1 }, note: 'n' },
    { person: { id: 'maya', first_name: 'Maya', avatar: 1 }, note: 'n' },
  ],
  note: null,
  other: null,
  answer: null,
  made_at: new Date(2026, 11, 3, 10, 0).toISOString(),
  closes_at: new Date(2026, 11, 10, 10, 0).toISOString(),
  opened_at: null,
  conversation_id: null,
  ...over,
});

describe('picking the second person', () => {
  const first = { id: 'ben', firstName: 'Ben' };
  const rows = (over: Partial<Parameters<typeof partnerSections>[0]> = {}) =>
    partnerSections({ network, first, waiting: new Map(), query: '', now, ...over }).flatMap((s) => s.rows);

  it('offers the people I met, without the first', () => {
    expect(rows().map((r) => r.firstName)).toEqual(['Maya']);
    expect(rows({ first: null }).map((r) => r.firstName)).toEqual(['Ben', 'Maya']);
  });

  it('finds them by name, tag and my own line', () => {
    expect(rows({ first: null, query: 'peugeot' }).map((r) => r.id)).toEqual(['maya']);
    expect(rows({ first: null, query: 'old bikes' }).map((r) => r.id)).toEqual(['ben']);
    expect(rows({ query: 'zzz' })).toEqual([]);
  });

  it('says so when these two already wait', () => {
    const waiting = waitingWith([made()], 'ben');
    expect(rows({ waiting })[0]).toMatchObject({ held: 'Already asked. Closes Thursday.' });
    expect(waitingWith([made({ status: 'closed' }), made({ role: 'introduced', people: null })], 'ben').size).toBe(0);
  });

  it('ends where it began', () => {
    expect(startedAt(undefined, 'ben')).toBe('/person/ben');
    expect(startedAt('people', 'ben')).toBe('/network/people');
    expect(startedAt('list', 'ben')).toBe('/introductions');
    expect(startedAt(undefined)).toBe('/introductions');
  });

  it('needs two people I met', () => {
    expect(canIntroduce(network)).toBe(true);
    expect(canIntroduce([ben, priya])).toBe(false);
  });
});

describe('one line to each', () => {
  it('spots the name of the other', () => {
    expect(namesTheOther('You and Maya both restore bikes', 'Ben', 'Maya')).toBe(true);
    expect(namesTheOther("Maya's garage is full", 'Ben', 'Maya')).toBe(true);
    expect(namesTheOther('You both love the Mayan coast', 'Ben', 'Maya')).toBe(false);
    expect(namesTheOther('Ben, you both restore bikes', 'Ben', 'Maya')).toBe(false);
  });

  it('lets ordinary words and a shared name pass', () => {
    expect(namesTheOther('You may both like this', 'Ben', 'May')).toBe(false);
    expect(namesTheOther('Sam, you would get along', 'Sam', 'sam')).toBe(false);
    expect(namesTheOther('Hi Ann, you would get along', 'Mary Ann', 'Ann')).toBe(false);
    expect(namesTheOther('Mary, you would get along', 'Mary Ann', 'Mary Lou')).toBe(false);
    expect(namesTheOther('J likes it', 'Ben', 'J')).toBe(false);
    expect(namesTheOther('Any (thing', 'Ben', 'A(b')).toBe(false);
  });

  it('asks for what is missing', () => {
    const line = (firstName: string, text: string) => ({ id: firstName, firstName, text });
    expect(lineError(line('Ben', ' '), line('Maya', ''))).toBe('Write a note to Ben.');
    expect(lineError(line('Maya', ''), line('Ben', 'Hi'))).toBe('Write a note to Maya too.');
    expect(lineError(line('Ben', 'Meet Maya'), line('Maya', 'Hi'))).toBe("Leave out Maya's name. Ben learns it when both say yes.");
    expect(lineError(line('Ben', 'You both restore old bikes'), line('Maya', 'Hi'))).toBeNull();
  });

  it('finds the name the server refused, however it is written', () => {
    const line = (firstName: string, text: string) => ({ id: firstName, firstName, text });
    const refused = (text: string, reader = 'Ben', other = 'Maya') => lineError(line(reader, text), line(other, 'Hi'), true);
    expect(refused('you should meet maya')).toMatch(/^Leave out Maya's name/);
    expect(refused('Ask for MAYA.')).toMatch(/^Leave out Maya's name/);
    expect(refused('you may both like it', 'Ben', 'May')).toMatch(/^Leave out May's name/);
    // It was the other line then, or a shared name: nothing is blamed that is fine.
    expect(refused('You both restore old bikes')).toBeNull();
    expect(refused('Sam, you would get along', 'Sam', 'sam')).toBeNull();
  });

  it('is one draft, whoever came first', () => {
    expect(pairKey('b', 'a')).toBe(pairKey('a', 'b'));
  });
});
