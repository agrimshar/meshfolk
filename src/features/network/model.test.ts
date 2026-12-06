import { describe, expect, it } from 'vitest';

import type { NetworkContact, SearchResult } from '@/lib/api.types';

import { askCountLine, bloom, fallbackIntroDraft, mergeSearch, midSentence, peopleRows, searchVM } from './model';

const contact = (over: Partial<NetworkContact> & Pick<NetworkContact, 'id' | 'first_name'>): NetworkContact => ({
  avatar: 1,
  tags: [],
  kind: 'met',
  connected_at: '2026-11-12T10:00:00Z',
  introduced_by_name: null,
  last_active_at: '2026-11-12T10:00:00Z',
  closeness_rank: null,
  ...over,
});

describe('bloom', () => {
  it('draws met contacts by closeness, 8 petals, the rest as a count', () => {
    const met = Array.from({ length: 10 }, (_, i) =>
      contact({ id: `m${i}`, first_name: `P${i}`, closeness_rank: 10 - i }),
    );
    const introduced = contact({ id: 'x', first_name: 'Jia', kind: 'introduced', introduced_by_name: 'Sam' });
    const b = bloom([...met, introduced]);
    expect(b.petals).toHaveLength(8);
    expect(b.petals[0]?.id).toBe('m9');
    expect(b.ribbonCount).toBe(2);
    expect(b.people.some((p) => p.id === 'x')).toBe(false);
  });
});

describe('peopleRows', () => {
  const list = [
    contact({ id: '1', first_name: 'Sam', tags: ['product-design', 'branding'] }),
    contact({ id: '2', first_name: 'Isabel' }),
    contact({ id: '3', first_name: 'Jia', kind: 'introduced', introduced_by_name: 'Dev' }),
  ];
  it('writes tags for met people and "Introduced by" for introduced ones', () => {
    const rows = peopleRows(list, '');
    expect(rows[0]?.subtitle).toBe('Product design, Branding');
    expect(rows[0]?.href).toBe('/person/1');
    expect(rows[2]?.subtitle).toBe('Introduced by Dev');
    expect(rows[2]?.weakTie).toBe(true);
    expect(rows[2]?.href).toBe('/intro/3');
  });
  it('finds by name: starts-with first, then contains', () => {
    expect(peopleRows(list, 'sa').map((r) => r.firstName)).toEqual(['Sam', 'Isabel']);
  });
});

describe('mergeSearch (keyword results stay put while AI refines)', () => {
  const sam = { id: 's', first_name: 'Sam', avatar: 1 };
  const dev = { id: 'd', first_name: 'Dev', avatar: 2 };
  const keyword: SearchResult = {
    tags: ['fundraising'],
    direct: [{ ...sam, tags: ['fundraising'], kind: 'met', introduced_by_name: null, matched_tags: ['fundraising'] }],
    through: [{ mutual: dev, count: 1 }],
  };
  const refined: SearchResult = {
    tags: ['fundraising', 'venture-capital'],
    direct: [{ ...sam, tags: ['fundraising'], kind: 'met', introduced_by_name: null, matched_tags: ['venture-capital'] }],
    through: [
      { mutual: dev, count: 2 },
      { mutual: sam, count: 1 },
    ],
  };
  it('keeps rows in place, unions tags, raises counts, appends new rows', () => {
    const merged = mergeSearch(keyword, refined)!;
    expect(merged.tags).toEqual(['fundraising', 'venture-capital']);
    expect(merged.direct[0]?.matched_tags).toEqual(['fundraising', 'venture-capital']);
    expect(merged.through.map((t) => [t.mutual.id, t.count])).toEqual([
      ['d', 2],
      ['s', 1],
    ]);
  });
  it('never lowers a count', () => {
    const lower = { ...refined, through: [{ mutual: dev, count: 0 }] };
    expect(mergeSearch({ ...keyword, through: [{ mutual: dev, count: 3 }] }, lower)!.through[0]?.count).toBe(3);
  });
  it('passes either side through alone', () => {
    expect(mergeSearch(keyword, undefined)).toBe(keyword);
    expect(mergeSearch(undefined, refined)).toBe(refined);
  });

  it('builds the frame 10 and 19 rows', () => {
    const vm = searchVM(keyword, '  Who knows fundraising? ');
    expect(vm.chips).toEqual([{ tag: 'fundraising', label: 'Fundraising' }]);
    expect(vm.through[0]).toMatchObject({
      title: 'Dev',
      subtitle: '1 person can help',
      askLabel: 'Ask Dev',
      accessibilityLabel: 'Dev knows 1 person who can help. Ask Dev for an introduction.',
    });
    expect(vm.through[0]?.askTarget).toEqual({
      mutual: { id: 'd', firstName: 'Dev', face: 2 },
      count: 1,
      ask: 'Who knows fundraising?',
      tags: ['fundraising'],
    });
    expect(vm.direct[0]?.messageLabel).toBe('Message');
  });
});

describe('Ask popup words', () => {
  it('writes the count line (frame 20) and the profile variant', () => {
    expect(askCountLine('Sam', 1)).toBe('Sam knows 1 person who can help. Sam picks who to introduce.');
    expect(askCountLine('Sam', 2)).toBe('Sam knows 2 people who can help. Sam picks who to introduce.');
    expect(askCountLine('Sam', null)).toBe('Sam picks who to introduce.');
  });
  it('drafts a plain request when AI is unavailable', () => {
    expect(fallbackIntroDraft('Who knows fundraising?', 'Sam', ['fundraising', 'venture-capital', 'startups'])).toBe(
      'Hi Sam, I am looking for someone who knows fundraising, venture capital and startups. Would you introduce me to someone you know?',
    );
    expect(fallbackIntroDraft('ML hiring advice', 'Dev', ['ml-hiring'])).toBe(
      'Hi Dev, I am looking for someone who knows ML hiring. Would you introduce me to someone you know?',
    );
    expect(fallbackIntroDraft('i need a lawyer', 'Sam', [])).toBe(
      'Hi Sam, would you introduce me to someone who can help with this? I need a lawyer.',
    );
    expect(fallbackIntroDraft('', 'Sam', [])).toBe('Hi Sam, ');
  });
});

describe('midSentence (a tag label inside the drafted request)', () => {
  it('lowercases a capitalised first word in any language', () => {
    expect(midSentence('Fundraising')).toBe('fundraising');
    expect(midSentence('Développement web')).toBe('développement web');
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
      'Hi Sam, I am looking for someone who knows développement web and café. Would you introduce me to someone you know?',
    );
  });

  it('keeps combining marks in a drafted request', () => {
    expect(fallbackIntroDraft('', 'Sam', ['विकास', 'việt-nam', 'क्षेत्र'])).toBe(
      'Hi Sam, I am looking for someone who knows विकास, việt nam and क्षेत्र. Would you introduce me to someone you know?',
    );
    expect(midSentence('İstanbul'.normalize('NFD'))).toBe('i̇stanbul'.normalize('NFD'));
  });
});
