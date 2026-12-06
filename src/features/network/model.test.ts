import { describe, expect, it } from 'vitest';

import type { AskStatus, NetworkContact, SearchResult } from '@/lib/api.types';

import {
  askAgainAt,
  askButtonVM,
  askChips,
  askCountLine,
  askLimitLine,
  askState,
  fallbackAskChips,
  nextAskChange,
  askInput,
  bloom,
  fallbackIntroDraft,
  MAX_ASK,
  mergeSearch,
  midSentence,
  networkCopy,
  peopleRows,
  searchVM,
} from './model';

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
      accessibilityLabel: 'Dev knows 1 person who can help. Ask for an introduction.',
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
    expect(askCountLine('Sam', 1)).toBe('Sam knows 1 person who can help and picks who to introduce.');
    expect(askCountLine('Sam', 2)).toBe('Sam knows 2 people who can help and picks who to introduce.');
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
      'Hi Sam, I need a lawyer. Would you introduce me to someone who can help?',
    );
    // A profile ask leads with the ask, so the request row shows it (F23, F25).
    expect(fallbackIntroDraft('Who knows a good accountant?', 'Sam', [])).toBe(
      'Hi Sam, who knows a good accountant? Would you introduce me to someone who can help?',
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

describe('askInput (the Network search field, fixes handoff F8)', () => {
  it('turns a pasted line break into a space: Return submits, it never adds a line', () => {
    expect(askInput('Help with\nmoving\r\n\napartments')).toBe('Help with moving apartments');
  });
  it('keeps at most MAX_ASK characters', () => {
    expect(askInput('a'.repeat(MAX_ASK + 20))).toHaveLength(MAX_ASK);
  });
  it('leaves each example ask as it is', () => {
    for (const example of networkCopy.examples) expect(askInput(example)).toBe(example);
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
      variant: 'primary',
      disabled: false,
    });
    expect(askButtonVM({ kind: 'ask' }, 'Sam', 'profile', NOW).label).toBe('Ask Sam for help');
    expect(askButtonVM({ kind: 'asked', requestId: 'r1' }, 'Sam', 'profile', NOW)).toEqual({
      label: 'Asked',
      accessibilityLabel: 'Asked Sam',
      variant: 'outline',
      disabled: false,
    });
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-05T21:40:00Z' }, 'Sam', 'search', NOW)).toEqual({
      label: 'Ask again at 9:40',
      accessibilityLabel: 'Ask Sam again at 9:40 PM today',
      variant: 'primary',
      disabled: true,
    });
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-06T02:40:00Z' }, 'Sam', 'profile', NOW).accessibilityLabel).toBe(
      'Ask Sam again at 2:40 AM tomorrow',
    );
    // The server's cooldown ends mid-minute: show the next whole minute, never one that would still be refused.
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-05T21:39:30.512Z' }, 'Sam', 'search', NOW).label).toBe('Ask again at 9:40');
    expect(askButtonVM({ kind: 'cooldown', until: '2026-12-05T21:59:01Z' }, 'Sam', 'search', NOW).accessibilityLabel).toBe(
      'Ask Sam again at 10:00 PM today',
    );
  });

  it('holds Send at a total limit, open requests first (the server checks them first)', () => {
    expect(askLimitLine(undefined, NOW)).toBeNull();
    expect(askLimitLine(status({ open_count: 4, daily_count: 9 }), NOW)).toBeNull();
    expect(askLimitLine(status({ open_count: 5 }), NOW)).toBe('You have 5 open requests. Cancel one to ask again.');
    const daily = status({ daily_count: 10, daily_free_at: '2026-12-06T09:00:00Z' });
    expect(askLimitLine(daily, NOW)).toBe("You've reached today's limit. Try again tomorrow.");
    expect(askLimitLine(daily, new Date('2026-12-06T09:00:00Z'))).toBeNull();
    expect(askLimitLine(status({ open_count: 5, daily_count: 10 }), NOW)).toBe(
      'You have 5 open requests. Cancel one to ask again.',
    );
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

describe('Suggested asks (fixes F23)', () => {
  it('uses up to 3 AI asks, tidied and without repeats', () => {
    expect(askChips(['  Someone who has raised a seed round ', 'Someone who has raised a seed round', 'Intro to a VC', 'A', 'B'], ['fundraising'])).toEqual([
      'Someone who has raised a seed round',
      'Intro to a VC',
      'A',
    ]);
  });
  it('falls back to the top 3 tags, and to nothing without tags', () => {
    expect(fallbackAskChips(['fundraising', 'ml-hiring', 'design', 'go'])).toEqual([
      'Someone who knows fundraising',
      'Someone who knows ML hiring',
      'Someone who knows design',
    ]);
    expect(askChips(null, ['fundraising'])).toEqual(['Someone who knows fundraising']);
    expect(askChips([], [])).toEqual([]);
    expect(askChips(null, [])).toEqual([]);
  });
});
