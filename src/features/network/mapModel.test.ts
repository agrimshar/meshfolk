import { describe, expect, it } from 'vitest';

import type { NetworkContact } from '@/lib/api.types';

import { haveCome, introducedLine, metLine, newcomers } from './mapModel';

const now = new Date(2026, 11, 24, 15, 0);
const contact = (first_name: string, hoursAgo: number, kind: NetworkContact['kind'] = 'met') =>
  ({ id: first_name, first_name, kind, connected_at: new Date(now.getTime() - hoursAgo * 3600_000).toISOString() }) as NetworkContact;
const names = (list: NetworkContact[]) => list.map((c) => c.first_name);

describe('who takes a place in front of me', () => {
  it('somebody I met since I last looked, in the order I met them', () => {
    const list = [contact('Priya', 0.1), contact('Sam', 2), contact('Dev', 30)];
    expect(names(newcomers(list, [], now.getTime()))).toEqual(['Sam', 'Priya']);
    expect(names(newcomers(list, ['Sam'], now.getTime()))).toEqual(['Priya']);
  });

  it('never somebody I was introduced to: that moment is the yes', () => {
    expect(newcomers([contact('Jun', 1, 'introduced')], [], now.getTime())).toEqual([]);
  });

  it('a phone that is new to me shows everybody at once, but for the last day', () => {
    expect(names(newcomers([contact('Sam', 23), contact('Dev', 25), contact('Kai', 400)], [], now.getTime()))).toEqual(['Sam']);
  });

  it('each of them once, however many I met in a day, and nobody is remembered for longer', () => {
    const fair = Array.from({ length: 80 }, (_, i) => contact(`p${i}`, i / 10));
    const seen = haveCome([...fair, contact('Dev', 30)], [...names(newcomers(fair, [], now.getTime())), 'Dev'], now.getTime());
    expect(newcomers(fair, seen, now.getTime())).toEqual([]);
    expect(seen).toHaveLength(80);
    expect(haveCome(fair, seen, now.getTime() + 24 * 3600_000)).toEqual([]);
  });
});

describe('what is said about them', () => {
  it('who, and when we met', () => {
    expect(metLine([contact('Priya', 1)], now)).toBe('Priya, met today');
    expect(metLine([contact('Priya', 20)], now)).toBe('Priya, met yesterday');
    expect(metLine([contact('Priya', 1), contact('Sam', 2)], now)).toBe('Priya and Sam, met today');
    expect(metLine([contact('Priya', 1), contact('Sam', 20)], now)).toBe('Priya and Sam, just met');
    expect(metLine(['Priya', 'Sam', 'Dev'].map((n) => contact(n, 1)), now)).toBe('Priya, Sam and Dev, met today');
    expect(metLine(['Priya', 'Sam', 'Dev', 'Kai'].map((n) => contact(n, 1)), now)).toBe('Priya, Sam and 2 others, met today');
  });

  it('a thread says whose introduction it is', () => {
    expect(introducedLine('Priya', 'Sam')).toBe('You introduced Priya and Sam');
  });
});
