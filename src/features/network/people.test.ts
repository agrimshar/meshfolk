import { describe, expect, it } from 'vitest';

import type { NetworkContact } from '@/lib/api.types';

import { peopleSections } from './people';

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
  it('shows my note under the name, else their tags or who introduced us', () => {
    expect(row('', 'Sam')).toMatchObject({ subtitle: 'Design Night, by the coffee', lines: 2, accessibilityLabel: 'Sam. Your note: Design Night, by the coffee' });
    expect(row('', 'Dev')).toMatchObject({ subtitle: 'Postgres', lines: 1, href: '/person/dev' });
    expect(row('', 'Jia')).toMatchObject({ subtitle: 'Introduced by Dev', weakTie: true, href: '/intro/jia' });
    expect(row('', 'Noor')).toMatchObject({ subtitle: '', accessibilityLabel: 'Noor' });
  });
  it('shows what matched in a search', () => {
    expect(row('brand', 'Sam').subtitle).toBe('Branding');
    // Found by the name: two whole tags, not all of them cut off.
    expect(row('dev', 'Dev').subtitle).toBe('Postgres');
    expect(row('coffee', 'Sam').subtitle).toBe('Design Night, by the coffee');
    expect(row('law', 'Jia').subtitle).toBe('Law');
  });
  it('never drops the words that go with the dashed ring', () => {
    const jia = contact('Jia', { kind: 'introduced', introduced_by_name: 'Dev', note: 'Lawyer' });
    expect(peopleSections([jia], { query: '', sort: 'recent' })[0].data[0].subtitle).toBe('Introduced by Dev. Lawyer');
  });
});
