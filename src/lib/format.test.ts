import { describe, expect, it } from 'vitest';

import {
  charCount,
  clockTime,
  countPeople,
  joinNames,
  metInPersonLine,
  monthKey,
  monthLabel,
  peopleCanHelp,
  relativeDay,
  relativeTime,
  shortDate,
  tidy,
} from './format';

// Tests run in UTC (vitest.config.mts).
const NOW = new Date('2026-12-05T15:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;

describe('relativeTime', () => {
  it.each([
    [ago(10_000), 'Just now'],
    [ago(1 * MIN), '1 min ago'],
    [ago(2 * MIN), '2 min ago'],
    [ago(59 * MIN), '59 min ago'],
    [ago(1 * HOUR), '1 hour ago'],
    [ago(5 * HOUR), '5 hours ago'],
    ['2026-12-04T23:00:00Z', 'Yesterday'],
    ['2026-12-03T10:00:00Z', '2 days ago'],
    ['2026-11-29T10:00:00Z', '6 days ago'],
    ['2026-11-28T10:00:00Z', 'Last week'],
    ['2026-11-22T10:00:00Z', 'Last week'],
    ['2026-11-20T10:00:00Z', 'Nov 20'],
    ['2025-11-20T10:00:00Z', 'Nov 20, 2025'],
  ])('%s -> %s', (at, expected) => {
    expect(relativeTime(at, NOW)).toBe(expected);
  });

  it('says "Just now" for a time slightly in the future (clock skew)', () => {
    expect(relativeTime(new Date(NOW.getTime() + 5000), NOW)).toBe('Just now');
  });
});

describe('relativeDay', () => {
  it.each([
    [ago(5_000), 'Just now'],
    [ago(3 * HOUR), 'Today'],
    ['2026-12-05T00:01:00Z', 'Today'],
    ['2026-12-04T12:00:00Z', 'Yesterday'],
    ['2026-12-01T12:00:00Z', '4 days ago'],
    ['2026-11-25T12:00:00Z', 'Last week'],
    ['2026-11-20T12:00:00Z', 'Nov 20'],
  ])('%s -> %s', (at, expected) => {
    expect(relativeDay(at, NOW)).toBe(expected);
  });
});

describe('metInPersonLine', () => {
  it('is "just now" for the first 10 minutes (frame 18)', () => {
    expect(metInPersonLine(ago(30_000), NOW)).toBe('Met in person, just now');
    expect(metInPersonLine(ago(9 * MIN), NOW)).toBe('Met in person, just now');
  });
  it('is "today" later the same day', () => {
    expect(metInPersonLine(ago(2 * HOUR), NOW)).toBe('Met in person, today');
  });
  it('is the date after that (frame 11)', () => {
    expect(metInPersonLine('2026-11-12T18:00:00Z', NOW)).toBe('Met in person, Nov 12');
  });
});

describe('dates', () => {
  it('writes short dates, adding the year only for another year', () => {
    expect(shortDate('2026-11-20T10:00:00Z', NOW)).toBe('Nov 20');
    expect(shortDate('2025-01-02T10:00:00Z', NOW)).toBe('Jan 2, 2025');
  });
  it('labels months for Past requests', () => {
    expect(monthLabel('2026-11-20T10:00:00Z', NOW)).toBe('November');
    expect(monthLabel('2025-10-01T10:00:00Z', NOW)).toBe('October 2025');
    expect(monthKey('2026-03-09T10:00:00Z')).toBe('2026-03');
  });
  it('writes 24-hour clock times with two digits', () => {
    expect(clockTime('2026-12-05T12:41:00Z')).toBe('12:41');
    expect(clockTime('2026-12-05T09:05:00Z')).toBe('09:05');
  });
});

describe('words', () => {
  it('joins names the way the frames do', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Sam'])).toBe('Sam');
    expect(joinNames(['Priya', 'Sam'])).toBe('Priya and Sam');
    expect(joinNames(['Agrim', 'Priya', 'Sam'])).toBe('Agrim, Priya and Sam');
  });
  it('counts people', () => {
    expect(countPeople(1)).toBe('1 person');
    expect(countPeople(3)).toBe('3 people');
    expect(peopleCanHelp(1)).toBe('1 person can help');
    expect(peopleCanHelp(2)).toBe('2 people can help');
  });
  it('counts characters and tidies white space', () => {
    expect(charCount(68, 120)).toBe('68 / 120');
    expect(tidy('  Hi   Sam,\n\nthere ')).toBe('Hi Sam, there');
  });
});
