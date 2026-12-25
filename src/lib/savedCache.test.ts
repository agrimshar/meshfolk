import type { PersistedClient } from '@tanstack/react-query-persist-client';
import { describe, expect, it } from 'vitest';

import { savedText, worthKeeping } from './savedCache';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const row = (queryKey: unknown[], daysOld: number, data: unknown = 'x') =>
  ({ queryKey, queryHash: JSON.stringify(queryKey), state: { data, dataUpdatedAt: NOW - daysOld * DAY } }) as unknown as PersistedClient['clientState']['queries'][number];

describe('a saved copy', () => {
  it.each([
    ['a page from yesterday', ['story', 'sam'], 1, true],
    ['a page from four weeks ago', ['messages', 'chat'], 29, true],
    ['a page from last month', ['messages', 'chat'], 31, false],
    ["somebody's page from last month", ['profile', 'sam'], 31, false],
    ['a list that did not change for months', ['network'], 90, true],
    ['my own profile, unchanged since summer', ['profile', 'me', 'agrim'], 150, true],
    ['what the lists were when they were loaded', ['versions'], 90, true],
  ])('%s', (_, key, daysOld, kept) => {
    expect(worthKeeping(row(key, daysOld), NOW)).toBe(kept);
  });
});

describe('all copies together', () => {
  const client = (queries: PersistedClient['clientState']['queries']): PersistedClient => ({ buster: '3', timestamp: NOW, clientState: { mutations: [], queries } });
  const keysIn = (text: string) => (JSON.parse(text) as PersistedClient).clientState.queries.map((q) => q.queryKey[0]);

  it('are saved as they are while there is room', () => {
    const all = client([row(['story', 'sam'], 1), row(['network'], 2)]);
    expect(savedText(all)).toBe(JSON.stringify(all));
  });

  it('give up the oldest pages first, never the lists', () => {
    const page = 'x'.repeat(1000);
    const all = client([row(['messages', 'old'], 20, page), row(['network'], 25, page), row(['story', 'new'], 1, page), row(['conversation', 'mid'], 9, page)]);
    const text = savedText(all, 3700);
    expect(text.length).toBeLessThanOrEqual(3700);
    expect(keysIn(text)).toEqual(['network', 'story', 'conversation']);
    expect(keysIn(savedText(all, 1500))).toEqual(['network']);
  });
});
