import { describe, expect, it } from 'vitest';

import {
  dayAhead,
  charCount,
  clock12,
  clockSpoken,
  clockTime,
  countPeople,
  joinNames,
  laterSpoken,
  listTime,
  listTimeSpoken,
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
  it('labels months for Past requests: the year on every month but this one (fixes F27)', () => {
    expect(monthLabel('2026-12-01T10:00:00Z', NOW)).toBe('December');
    expect(monthLabel('2026-11-20T10:00:00Z', NOW)).toBe('November 2026');
    expect(monthLabel('2025-12-20T10:00:00Z', NOW)).toBe('December 2025');
    expect(monthLabel('2025-10-01T10:00:00Z', NOW)).toBe('October 2025');
    expect(monthKey('2026-03-09T10:00:00Z')).toBe('2026-03');
  });
  it('writes 24-hour clock times with two digits', () => {
    expect(clockTime('2026-12-05T12:41:00Z')).toBe('12:41');
    expect(clockTime('2026-12-05T09:05:00Z')).toBe('09:05');
  });
});

// NOW is Saturday 5 December 2026, 15:00 (UTC).
describe('request times (fixes F25)', () => {
  it.each([
    ['2026-12-05T09:41:00Z', '9:41', '9:41 AM'],
    ['2026-12-05T00:05:00Z', '12:05', '12:05 AM'],
    ['2026-12-05T12:30:00Z', '12:30', '12:30 PM'],
    // Later today (a phone clock behind the server): still the time.
    ['2026-12-05T21:40:00Z', '9:40', '9:40 PM'],
    ['2026-12-04T23:00:00Z', 'Fri', 'Friday'],
    ['2026-12-01T10:00:00Z', 'Tue', 'Tuesday'],
    // 6 days ago is the last weekday name; 7 days ago is a date.
    ['2026-11-29T10:00:00Z', 'Sun', 'Sunday'],
    ['2026-11-28T10:00:00Z', 'Nov 28', 'Nov 28'],
    ['2025-11-28T10:00:00Z', 'Nov 28, 2025', 'Nov 28, 2025'],
  ])('%s -> %s (%s)', (at, shown, spoken) => {
    expect(listTime(at, NOW)).toBe(shown);
    expect(listTimeSpoken(at, NOW)).toBe(spoken);
  });
  it('writes a 12-hour clock with no AM or PM, and says it in full', () => {
    expect(clock12('2026-12-05T21:40:00Z')).toBe('9:40');
    expect(clockSpoken('2026-12-05T21:40:00Z')).toBe('9:40 PM');
    expect(clock12('2026-12-05T10:00:00Z')).toBe('10:00');
  });
  it('says a coming time with its day', () => {
    expect(laterSpoken('2026-12-05T21:40:00Z', NOW)).toBe('9:40 PM today');
    expect(laterSpoken('2026-12-06T02:40:00Z', NOW)).toBe('2:40 AM tomorrow');
    expect(laterSpoken('2026-12-08T02:40:00Z', NOW)).toBe('2:40 AM Dec 8');
  });
  it('names a coming day, a week away as "next"', () => {
    const days = ['2026-12-05T23:00:00Z', '2026-12-06T01:00:00Z', '2026-12-11T09:00:00Z', '2026-12-12T09:00:00Z', '2026-12-13T09:00:00Z'];
    expect(days.map((d) => dayAhead(d, NOW))).toEqual(['today', 'tomorrow', 'Friday', 'next Saturday', 'Dec 13']);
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
