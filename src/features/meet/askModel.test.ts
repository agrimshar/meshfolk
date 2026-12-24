import { describe, expect, it } from 'vitest';

import { nextAsk } from './askModel';

const now = new Date('2026-12-24T18:00:00Z');
const ask = (id: string, first_name: string, minutes: number) => ({
  id, first_name, avatar: 1, asked_at: new Date(now.getTime() - minutes * 60_000).toISOString(),
});

describe('"Nora scanned your code"', () => {
  it('shows who, when, and nothing else', () => {
    expect(nextAsk([ask('a', 'Nora', 5)], [], now)).toMatchObject({
      id: 'a', title: 'Nora scanned your code', when: '5 min ago', acceptLabel: 'Connect', declineLabel: 'Not now', reportLabel: 'Report Nora', more: null,
    });
  });
  it('several wait their turn, the newest first', () => {
    const asks = [ask('c', 'Ines', 0), ask('b', 'Leo', 2), ask('a', 'Nora', 5)];
    expect(nextAsk(asks, [], now)).toMatchObject({ id: 'c', when: 'Just now', more: '2 more after this' });
    expect(nextAsk(asks, ['c'], now)).toMatchObject({ id: 'b', more: '1 more after this' });
  });
  it('a newer one waits behind the one on screen', () => {
    const asks = [ask('c', 'Ines', 0), ask('a', 'Nora', 5)];
    expect(nextAsk(asks, [], now, 'a')).toMatchObject({ id: 'a', more: '1 more after this' });
    expect(nextAsk(asks, ['a'], now, 'a')).toMatchObject({ id: 'c' });
  });
  it('closed for now, or none', () => {
    expect(nextAsk([ask('a', 'Nora', 5)], ['a'], now)).toBeNull();
    expect(nextAsk([], [], now)).toBeNull();
  });
});
