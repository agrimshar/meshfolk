import { describe, expect, it } from 'vitest';

import type { KeptAsk } from '@/lib/api.types';

import { canKeep, keptAskVM, keptWith } from './keptModel';

const now = new Date(2026, 11, 24, 9, 0);
const ask: KeptAsk = {
  id: 'k',
  message: 'Someone who can fix a bicycle',
  tags: ['bicycles'],
  kept_at: new Date(2026, 11, 24).toISOString(),
  closes_at: new Date(2027, 1, 22, 12).toISOString(),
  found: [
    { person: { id: 's', first_name: 'Sam', avatar: 1 }, direct: true, told_at: now.toISOString() },
    { person: { id: 'd', first_name: 'Dev', avatar: 2 }, direct: false, told_at: now.toISOString() },
  ],
};

describe('keptAskVM', () => {
  it('has the words, until when, and who may be able to help, without a number', () => {
    const vm = keptAskVM(ask, now);
    expect(vm).toMatchObject({ words: 'Someone who can fix a bicycle', until: 'Until Feb 22, 2027' });
    expect(vm.found.map((f) => f.line)).toEqual(['Sam may be able to help', 'Dev may now know someone who can help']);
  });

  it('asks a person with the words kept', () => {
    expect(keptAskVM(ask, now).found[0]?.askTarget).toEqual({
      mutual: { id: 's', firstName: 'Sam', face: 1 }, count: null, ask: '', tags: ['bicycles'], message: 'Someone who can fix a bicycle',
    });
  });
});

describe('keeping words', () => {
  it('knows words that are kept already', () => {
    expect(keptWith([ask], ' someone who can  fix a Bicycle ')?.id).toBe('k');
    expect(keptWith([ask], 'someone who can cook')).toBeUndefined();
    expect(keptWith(undefined, 'x')).toBeUndefined();
  });
  it('needs something to keep, up to 500 characters', () => {
    expect([canKeep('  '), canKeep('A cook'), canKeep('x'.repeat(501))]).toEqual([false, true, false]);
  });
});
