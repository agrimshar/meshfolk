import { describe, expect, it } from 'vitest';

import type { DirectMatch, NetworkContact } from '@/lib/api.types';

import { findMine, peopleSections, type Known } from './people';

const NOW = new Date('2026-12-05T15:00:00Z');
const contact = (first_name: string, over: Partial<NetworkContact> = {}): NetworkContact => ({
  id: first_name.toLowerCase(),
  first_name,
  avatar: 1,
  tags: [],
  kind: 'met',
  connected_at: '2026-11-12T10:00:00Z',
  introduced_by_name: null,
  last_active_at: '2026-11-12T10:00:00Z',
  closeness_rank: null,
  note: null,
  ...over,
});
const list = [
  contact('Sam', { tags: ['product-design', 'branding'], note: 'Design Night, by the coffee' }),
  contact('Dev', { connected_at: '2026-12-01T10:00:00Z', tags: ['postgres'] }),
  contact('Noor', { connected_at: '2025-12-20T10:00:00Z' }),
  contact('Ana', { connected_at: '2026-11-20T10:00:00Z' }),
  contact('Jia', { kind: 'introduced', introduced_by_name: 'Dev', connected_at: '2026-12-02T10:00:00Z', tags: ['law'] }),
];
const shape = (options: { query?: string; sort?: 'recent' | 'name' } = {}) =>
  peopleSections(list, { query: '', sort: 'recent', now: NOW, ...options }).map((s) => [s.title, s.data.map((r) => r.firstName)]);

describe('peopleSections', () => {
  it('puts the people I met under the month I met them, newest first, then who I was introduced to', () => {
    expect(shape()).toEqual([
      ['December', ['Dev']],
      ['November 2026', ['Ana', 'Sam']],
      ['December 2025', ['Noor']],
      ['Introduced to you', ['Jia']],
    ]);
  });
  it('is one list by name', () => {
    expect(shape({ sort: 'name' })).toEqual([[null, ['Ana', 'Dev', 'Jia', 'Noor', 'Sam']]]);
  });
  it('is one list while searching, and none when nobody matches', () => {
    expect(shape({ query: ' dev' })).toEqual([[null, ['Dev', 'Jia']]]);
    expect(shape({ query: 'zzz' })).toEqual([]);
    expect(peopleSections([], { query: '', sort: 'recent' })).toEqual([]);
  });

  const row = (query: string, name: string) =>
    peopleSections(list, { query, sort: 'name', now: NOW })
      .flatMap((s) => s.data)
      .find((r) => r.firstName === name)!;
  it('shows their tags or who introduced us, and under that my line, marked as mine', () => {
    expect(row('', 'Sam')).toMatchObject({
      subtitle: 'Product design, Branding',
      aside: { text: 'Design Night, by the coffee', mine: true },
      accessibilityLabel: 'Sam. Product design, Branding. Your private line: Design Night, by the coffee',
    });
    expect(row('', 'Dev')).toMatchObject({ subtitle: 'Postgres', aside: null, href: '/person/dev' });
    expect(row('', 'Jia')).toMatchObject({ subtitle: 'Introduced by Dev', weakTie: true, href: '/intro/jia' });
    expect(row('', 'Noor')).toMatchObject({ subtitle: '', accessibilityLabel: 'Noor' });
  });
  it('shows what matched in a search', () => {
    expect(row('brand', 'Sam').subtitle).toBe('Branding');
    // Found by the name: two whole tags, not all of them cut off.
    expect(row('dev', 'Dev').subtitle).toBe('Postgres');
    expect(row('coffee', 'Sam').aside).toEqual({ text: 'Design Night, by the coffee', mine: true });
    expect(row('law', 'Jia')).toMatchObject({ subtitle: 'Law', aside: { text: 'Introduced by Dev', mine: false } });
  });
  it('never drops the words that go with the dashed ring', () => {
    const jia = contact('Jia', { kind: 'introduced', introduced_by_name: 'Dev', tags: ['law'], note: 'Sails' });
    const shown = (query: string) => peopleSections([jia], { query, sort: 'recent' })[0].data[0];
    expect(shown('')).toMatchObject({ subtitle: 'Introduced by Dev', aside: { text: 'Sails', mine: true } });
    expect(shown('law')).toMatchObject({ subtitle: 'Introduced by Dev. Law', aside: { text: 'Sails', mine: true } });
  });

  it('tells two people of one name apart, by my line or by when we met', () => {
    const sams = [
      contact('Sam', { id: 'a', tags: ['design'], connected_at: '2026-10-02T10:00:00Z' }),
      contact('Sam', { id: 'b', tags: ['design'], connected_at: '2025-10-02T10:00:00Z' }),
      contact('sam', { id: 'c', tags: ['design'], note: 'Red bicycle' }),
      contact('Dev', { tags: ['design'] }),
    ];
    const asides = (options: { query: string; sort: 'recent' | 'name' }) =>
      Object.fromEntries(peopleSections(sams, { ...options, now: NOW }).flatMap((s) => s.data.map((r) => [r.id, r.aside?.text ?? null])));
    const apart = { a: 'Met in October', b: 'Met in October 2025', c: 'Red bicycle', dev: null };
    expect(asides({ query: 'design', sort: 'recent' })).toEqual(apart);
    expect(asides({ query: '', sort: 'name' })).toEqual(apart);
    // Under their months the titles say it.
    expect(asides({ query: '', sort: 'recent' })).toEqual({ ...apart, a: null, b: null });
  });

  it('finds their own sentence where this phone has read it, and shows the words around it', () => {
    const dev: Known = { ...contact('Dev', { tags: ['postgres'] }), sentence: 'I restore old wooden boats' };
    expect(peopleSections([dev], { query: 'boats', sort: 'recent', now: NOW })[0].data[0]).toMatchObject({ subtitle: 'I restore old wooden boats' });
    expect(peopleSections([{ ...dev, sentence: null }], { query: 'boats', sort: 'recent', now: NOW })).toEqual([]);
  });
});

describe('findMine (a search on Network)', () => {
  const mine = [
    contact('Sam', { id: 's', tags: ['branding', 'design-systems'], note: 'Keeps bees on her roof' }),
    contact('Dev', { id: 'd', tags: ['bookkeeping'] }),
  ];
  const direct = (id: string, first_name: string, matched_tags: string[]): DirectMatch => ({
    id, first_name, avatar: 2, tags: ['cooking', ...matched_tags], kind: 'met', introduced_by_name: null, matched_tags,
  });

  it('finds a name, a tag or my line on this phone, and says my line is mine', () => {
    expect(findMine(mine, 'Sam').map((r) => r.firstName)).toEqual(['Sam']);
    expect(findMine(mine, 'design')[0]?.subtitle).toBe('Design systems');
    expect(findMine(mine, 'bees')[0]).toMatchObject({ firstName: 'Sam', subtitle: 'Branding, Design systems', aside: { text: 'Keeps bees on her roof', mine: true } });
  });
  it('puts what only the server found after them, nobody twice, with the reason', () => {
    const rows = findMine(mine, 'sam', [direct('d', 'Dev', ['bookkeeping']), direct('s', 'Sam', []), direct('n', 'Noor', ['tax'])]);
    expect(rows.map((r) => [r.firstName, r.subtitle])).toEqual([
      ['Sam', 'Branding, Design systems'],
      ['Dev', 'Bookkeeping'],
      ['Noor', 'Tax'],
    ]);
  });
});
