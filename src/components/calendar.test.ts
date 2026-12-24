import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  addDays,
  addMonths,
  chatDay,
  clampKey,
  dayKey,
  dayLong,
  dayParts,
  dayShort,
  inRange,
  monthTitle,
  monthWeeks,
  movedDay,
  movedIndex,
  regionOf,
  startsDay,
  timeChoices,
  timeLabel,
  weekdayHeads,
} from './calendar';

const us = { weekStart: 0, hour12: true, dayFirst: false };
const de = { weekStart: 1, hour12: false, dayFirst: true };

afterEach(() => vi.unstubAllGlobals());

describe('regionOf', () => {
  const expected = [
    ['en-US', us],
    ['en-GB', { weekStart: 1, hour12: false, dayFirst: true }],
    ['de-DE', de],
    ['en-DE', de],
    ['pt-BR', { weekStart: 0, hour12: false, dayFirst: true }],
    ['ja-JP', { weekStart: 0, hour12: false, dayFirst: false }],
    ['ar-EG', { weekStart: 6, hour12: true, dayFirst: true }],
    ['en', us],
  ] as const;

  it.each(expected)('%s', (locale, region) => expect(regionOf(locale)).toEqual(region));

  it.each(expected)('%s, on an engine without Intl.Locale', (locale, region) => {
    vi.stubGlobal('Intl', { DateTimeFormat: Intl.DateTimeFormat });
    expect(regionOf(locale).weekStart).toBe(region.weekStart);
  });

  it('never throws on a tag it does not know', () => {
    expect(regionOf('not a locale')).toEqual({ ...us, weekStart: 1 });
  });
});

describe('days', () => {
  it('a day is the local one', () => expect(dayKey(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24'));

  it('moves over months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonths('2026-12-31', 2)).toBe('2027-02-28');
  });

  it('range ends are inside', () => {
    expect(inRange('2026-12-24', '2026-12-24', '2026-12-24')).toBe(true);
    expect(inRange('2026-12-23', '2026-12-24')).toBe(false);
    expect(inRange('2026-12-23')).toBe(true);
    expect(clampKey('2026-01-01', '2026-02-01', '2026-03-01')).toBe('2026-02-01');
    expect(clampKey('2026-04-01', '2026-02-01', '2026-03-01')).toBe('2026-03-01');
  });

  it.each([0, 1, 6])('a month has every day once, under its weekday (week starts on %i)', (weekStart) => {
    for (const month of ['2026-02-10', '2026-03-31', '2026-12-01', '2028-02-29']) {
      const weeks = monthWeeks(month, weekStart);
      const days = weeks.flat().filter((d) => d !== null);
      expect(days).toHaveLength(new Date(Date.UTC(dayParts(month).year, dayParts(month).month + 1, 0)).getUTCDate());
      expect(new Set(days).size).toBe(days.length);
      for (const week of weeks) {
        expect(week).toHaveLength(7);
        expect(week.some((d) => d !== null)).toBe(true);
        week.forEach((d, i) => d && expect(dayParts(d).weekday).toBe((weekStart + i) % 7));
      }
    }
  });

  it('heads follow the first day of the week', () => {
    expect(weekdayHeads(1).map((h) => h.short).join(' ')).toBe('Mo Tu We Th Fr Sa Su');
    expect(weekdayHeads(6)[0]).toEqual({ short: 'Sa', long: 'Saturday' });
  });

  it('keys move the day', () => {
    const from = '2026-12-24'; // a Thursday
    expect(movedDay(from, 'ArrowLeft', 1)).toBe('2026-12-23');
    expect(movedDay(from, 'ArrowDown', 1)).toBe('2026-12-31');
    expect(movedDay(from, 'Home', 1)).toBe('2026-12-21');
    expect(movedDay(from, 'Home', 0)).toBe('2026-12-20');
    expect(movedDay(from, 'End', 1)).toBe('2026-12-27');
    expect(movedDay(from, 'PageDown', 1)).toBe('2027-01-24');
    expect(movedDay(from, 'a', 1)).toBeNull();
  });

  it('words', () => {
    expect(monthTitle('2026-12-24')).toBe('December 2026');
    expect(dayShort('2026-12-24', us, '2026-01-01')).toBe('Thu, Dec 24');
    expect(dayShort('2026-12-24', de, '2026-01-01')).toBe('Thu, 24 Dec');
    expect(dayShort('2027-01-01', us, '2026-01-01')).toBe('Fri, Jan 1, 2027');
    expect(dayShort('2027-01-01', de, '2026-01-01')).toBe('Fri, 1 Jan 2027');
    expect(dayLong('2026-12-24', us)).toBe('Thursday, December 24, 2026');
    expect(dayLong('2026-12-24', de)).toBe('Thursday, 24 December 2026');
  });
});

describe('times', () => {
  it('every step of the day, inside the range', () => {
    expect(timeChoices({})).toHaveLength(48);
    expect(timeChoices({ step: 15, min: '09:10', max: '10:00' })).toEqual(['09:15', '09:30', '09:45', '10:00']);
  });

  it('keeps a value between two steps in its place', () => {
    expect(timeChoices({ min: '09:00', max: '10:00', keep: '09:41' })).toEqual(['09:00', '09:30', '09:41', '10:00']);
    expect(timeChoices({ min: '09:00', max: '10:00', keep: '09:30' })).toHaveLength(3);
  });

  it('reads on both clocks', () => {
    expect(['00:00', '09:05', '12:00', '23:30'].map((t) => timeLabel(t, us))).toEqual(['12:00 AM', '9:05 AM', '12:00 PM', '11:30 PM']);
    expect(timeLabel('09:05', de)).toBe('09:05');
  });

  it('keys move through the list and stop at its ends', () => {
    expect(movedIndex(0, 'ArrowUp', 10)).toBe(0);
    expect(movedIndex(4, 'ArrowDown', 10)).toBe(5);
    expect(movedIndex(4, 'End', 10)).toBe(9);
    expect(movedIndex(4, 'PageDown', 10)).toBe(9);
    expect(movedIndex(4, 'Enter', 10)).toBeNull();
  });
});

describe('days of a chat', () => {
  const now = new Date(2026, 11, 24, 9, 0);
  it.each([
    [new Date(2026, 11, 24, 0, 1), 'Today'],
    [new Date(2026, 11, 24, 9, 5), 'Today'],
    [new Date(2026, 11, 23, 23, 59), 'Yesterday'],
    [new Date(2026, 11, 18, 12), 'Friday'],
    [new Date(2026, 11, 17, 12), 'Dec 17'],
    [new Date(2025, 10, 12, 12), 'Nov 12, 2025'],
  ])('%s', (sent, words) => expect(chatDay(sent, now)).toBe(words));

  it('a new day starts at midnight, not after 24 hours', () => {
    expect(startsDay(now, null)).toBe(true);
    expect(startsDay(new Date(2026, 11, 24, 0, 1), new Date(2026, 11, 23, 23, 59))).toBe(true);
    expect(startsDay(new Date(2026, 11, 24, 23), new Date(2026, 11, 24, 1))).toBe(false);
  });
});
