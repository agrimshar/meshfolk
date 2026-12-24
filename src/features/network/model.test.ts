import { describe, expect, it } from 'vitest';

import type { NetworkContact, SearchResult } from '@/lib/api.types';

import { MAX_ASK } from './askModel';
import {
  askInput,
  bloom,
  exampleAsks,
  isEcho,
  isSameAsk,
  isSearch,
  isShortSearch,
  mergeSearch,
  networkCopy,
  searchSpoken,
  searchVM,
  tagsToAdd,
  whyTags,
} from './model';
import { findMine } from './people';

const contact = (over: Partial<NetworkContact> & Pick<NetworkContact, 'id' | 'first_name'>): NetworkContact => ({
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

  it('says what each can help with while there are three or fewer', () => {
    const met = ['Sam', 'Dev', 'Noor', 'Kai'].map((first_name, i) =>
      contact({ id: `m${i}`, first_name, closeness_rank: i, tags: i === 1 ? [] : ['product-design', 'branding', 'figma'] }),
    );
    expect(bloom(met.slice(0, 3)).people.map((p) => p.helps)).toEqual([['Product design', 'Branding'], undefined, ['Product design', 'Branding']]);
    expect(bloom(met).people.every((p) => p.helps === undefined)).toBe(true);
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
      accessibilityLabel: 'Dev knows 1 person who can help.',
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

describe('what is searched', () => {
  it('three letters or more at once; two after a longer pause; one never', () => {
    expect(['', 'f', 'ui', 'fun', 'क्षे'].map(isSearch)).toEqual([false, false, false, true, true]);
    expect(['数', '数据', 'データ', '법률'].map(isSearch)).toEqual([false, true, true, true]);
    expect(['f', 'ui', 'AI', '数', '👍👍', 'fun'].map(isShortSearch)).toEqual([false, true, true, true, false, false]);
    expect(isSearch('👍👍')).toBe(false);
  });

  it('results stay while the same ask is typed on or taken back, and go for another ask', () => {
    expect(isSameAsk('fundr', 'fundraising')).toBe(true);
    expect(isSameAsk('Fundraising', 'fund')).toBe(true);
    expect(isSameAsk('ui', 'UI design')).toBe(true);
    expect(isSameAsk('fundraising', 'design')).toBe(false);
    expect(isSameAsk('Someone who knows fundraising', 'Someone who can cook')).toBe(false);
    expect(isSameAsk('', 'design')).toBe(false);
  });

  it('is said aloud in one sentence', () => {
    const [sam, dev] = [{ id: 's', first_name: 'Sam', avatar: 1 }, { id: 'd', first_name: 'Dev', avatar: 2 }];
    const direct = [{ ...sam, tags: ['design'], kind: 'met' as const, introduced_by_name: null, matched_tags: ['design'] }];
    const through = [{ mutual: sam, count: 1 }, { mutual: dev, count: 2 }];
    const spoken = (found: Partial<SearchResult>) => searchSpoken(searchVM({ tags: [], direct: [], through: [], ...found }, 'design'));
    expect(spoken({ direct, through: [through[1]!] })).toBe('Found Sam, and Dev knows 2 people who can help.');
    expect(spoken({ direct, through })).toBe('Found Sam, and Sam and Dev each know someone who can help.');
    expect(spoken({ through: [through[1]!] })).toBe('Dev knows 2 people who can help.');
    expect(spoken({ direct })).toBe('Found Sam.');
    expect(spoken({})).toBe('No one matches yet, but you can ask someone anyway or keep looking.');
  });

  it('a name, a tag or my line finds my own people on this phone, before what the server found', () => {
    const mine = [
      contact({ id: 's', first_name: 'Sam', tags: ['branding', 'design-systems'], note: 'Keeps bees on her roof' }),
      contact({ id: 'd', first_name: 'Dev', tags: ['bookkeeping'] }),
    ];
    const rows = (query: string, result?: SearchResult) => searchVM(result, query, findMine(mine, query)).direct;
    expect(rows('Sam').map((r) => r.firstName)).toEqual(['Sam']);
    expect(rows('design')[0]?.subtitle).toBe('Design systems');
    expect(rows('bees')[0]).toMatchObject({ firstName: 'Sam', subtitle: 'Keeps bees on her roof', lines: 2 });
    const server: SearchResult = {
      tags: ['bookkeeping'],
      direct: [
        { id: 'd', first_name: 'Dev', avatar: 2, tags: ['cooking', 'bookkeeping'], kind: 'met', introduced_by_name: null, matched_tags: ['bookkeeping'] },
        { id: 's', first_name: 'Sam', avatar: 1, tags: ['branding'], kind: 'met', introduced_by_name: null, matched_tags: [] },
      ],
      through: [],
    };
    // Dev is not there twice, and a match the phone did not see comes after, with the reason.
    expect(rows('sam', server).map((r) => [r.firstName, r.subtitle])).toEqual([['Sam', 'Keeps bees on her roof'], ['Dev', 'Bookkeeping']]);
  });

  it('two whole tags at most say why somebody is there', () => {
    const tags = ['branding', 'product-design', 'design-systems', 'web-design'];
    expect(whyTags(tags, 'design')).toEqual(['product-design', 'design-systems']);
    expect(whyTags(tags, 'help with a logo', ['branding'])).toEqual(['branding']);
    // Found by the name: what they can help with.
    expect(whyTags(tags, 'Sam')).toEqual(['branding', 'product-design']);
    expect(whyTags([], 'Sam')).toEqual([]);
  });

  it('a matched tag that is the very word I typed is no news', () => {
    const chip = (tag: string, label: string) => ({ tag, label });
    expect(isEcho([chip('product-design', 'Product design')], ' product Design ')).toBe(true);
    expect(isEcho([chip('product-design', 'Product design')], 'design')).toBe(false);
    expect(isEcho([chip('product-design', 'Product design'), chip('branding', 'Branding')], 'product design')).toBe(false);
    expect(isEcho([], '')).toBe(false);
  });

  it('AI tags are searched only when one is new', () => {
    expect(tagsToAdd(['fundraising', 'pitching'], ['fundraising'])).toEqual(['fundraising', 'pitching']);
    expect(tagsToAdd(['fundraising'], ['fundraising', 'startups'])).toEqual([]);
    expect(tagsToAdd([], [])).toEqual([]);
  });
});

describe('askInput (the Network search field, fixes handoff F8)', () => {
  it('turns a pasted line break into a space: Return submits, it never adds a line', () => {
    expect(askInput('Help with\nmoving\r\n\napartments')).toBe('Help with moving apartments');
  });
  it('keeps at most MAX_ASK characters', () => {
    expect(askInput('a'.repeat(MAX_ASK + 20))).toHaveLength(MAX_ASK);
  });
  it('offers my own asks from before, then the fixed ones: never what others know', () => {
    expect(exampleAsks([])).toEqual([...networkCopy.examples]);
    expect(exampleAsks(['Someone who can fix a bicycle.', 'someone who can fix a bicycle', 'x'.repeat(80), 'A plumber', 'A cook'])).toEqual([
      'Someone who can fix a bicycle',
      'A plumber',
      'Someone who knows fundraising',
    ]);
    expect(exampleAsks(['Feedback on a design'])).toEqual(['Feedback on a design', 'Someone who knows fundraising', 'Help moving apartments']);
  });
  it('leaves each example ask as it is', () => {
    for (const example of networkCopy.examples) expect(askInput(example)).toBe(example);
  });
});
