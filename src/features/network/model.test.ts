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
  restBeforeSearch,
  searchSpoken,
  searchVM,
  tagsToAdd,
  typingGap,
  whyTags,
} from './model';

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
  it('draws met contacts by closeness, and nobody I was only introduced to', () => {
    const met = Array.from({ length: 10 }, (_, i) =>
      contact({ id: `m${i}`, first_name: `P${i}`, closeness_rank: 10 - i }),
    );
    const introduced = contact({ id: 'x', first_name: 'Jia', kind: 'introduced', introduced_by_name: 'Sam' });
    const b = bloom([...met, introduced]);
    expect(b.people).toHaveLength(10);
    expect(b.people[0]?.id).toBe('m9');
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

  it('says who may know someone, with a covered face for each, three at most', () => {
    const vm = searchVM(keyword, '  Who knows fundraising? ');
    expect(vm.chips).toEqual([{ tag: 'fundraising', label: 'Fundraising' }]);
    expect(vm.through[0]).toMatchObject({ title: 'Dev may know someone who can help', covered: 1 });
    expect(vm.through[0]?.askTarget).toEqual({
      mutual: { id: 'd', firstName: 'Dev', face: 2 },
      count: 1,
      ask: 'Who knows fundraising?',
      tags: ['fundraising'],
    });
    const many = searchVM({ ...keyword, through: [{ mutual: dev, count: 12 }] }, 'x').through[0];
    expect(many).toMatchObject({ title: 'Dev may know 12 people who can help', covered: 3 });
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
    const [viaSam, viaDev] = [{ mutual: sam, count: 1 }, { mutual: dev, count: 2 }];
    const spoken = (direct: { firstName: string }[], through: SearchResult['through']) =>
      searchSpoken({ direct, through: searchVM({ tags: [], direct: [], through }, 'design').through });
    const found = [{ firstName: 'Sam' }];
    expect(spoken(found, [viaDev])).toBe('Found Sam, and Dev may know 2 people who can help.');
    expect(spoken(found, [viaSam, viaDev])).toBe('Found Sam, and Sam and Dev may each know someone who can help.');
    expect(spoken([], [viaDev])).toBe('Dev may know 2 people who can help.');
    expect(spoken(found, [])).toBe('Found Sam.');
    expect(spoken([], [])).toBe("No one matches yet. Keep looking, and you'll hear when someone may be able to help.");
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

describe('how long typing rests before a search', () => {
  /** How many times typing rested long enough while these gaps passed, and once more at the end. */
  const searches = (gaps: readonly number[], least: number) => {
    let gap = 0;
    let count = 0;
    for (const since of gaps) {
      if (gap > 0 && since > restBeforeSearch(gap, least)) count += 1;
      gap = typingGap(gap, since);
    }
    return count + 1;
  };

  it('is the shortest one for whoever types at an ordinary speed', () => {
    const gap = [140, 180, 120, 200, 160].reduce(typingGap, 0);
    expect(restBeforeSearch(gap, 400)).toBe(400);
    expect(restBeforeSearch(0, 400)).toBe(400);
  });

  it('follows a slow typist: a sentence is a search or two, not one for each letter', () => {
    const slow = Array.from({ length: 22 }, (_, i) => 450 + [-90, 40, 120, -60, 0][i % 5]!);
    expect(slow.filter((since) => since > 400).length).toBeGreaterThan(10); // each was a search with a fixed rest
    expect(searches(slow, 400)).toBe(1);
  });

  it('never makes anybody wait longer than 1.2 seconds, and a pause to think is no typing speed', () => {
    expect(restBeforeSearch(1_400, 400)).toBe(1_200);
    expect(typingGap(160, 20_000)).toBe(160);
    expect(typingGap(0, 1_800_000_000_000)).toBe(0); // the first letter of all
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
  it('starts with what the person I know best can help with, so the first tap finds somebody', () => {
    const known = [
      contact({ id: 'a', first_name: 'Ana', closeness_rank: 2, tags: ['moving-help'] }),
      contact({ id: 's', first_name: 'Sam', closeness_rank: 1, tags: ['product-design', 'fundraising'] }),
      contact({ id: 'd', first_name: 'Dev', closeness_rank: 3 }),
    ];
    // Of the fixed ones first those that a tag in my network answers.
    expect(exampleAsks([], known)).toEqual(['Help with product design', 'Someone who knows fundraising', 'Feedback on a design']);
    expect(exampleAsks(['A plumber', 'A cook', 'A singer'], known)).toEqual(['Help with product design', 'A plumber', 'A cook']);
    expect(exampleAsks([], [contact({ id: 'd', first_name: 'Dev' })])).toEqual([...networkCopy.examples]);
  });
  it('leaves each example ask as it is', () => {
    for (const example of networkCopy.examples) expect(askInput(example)).toBe(example);
  });
});
