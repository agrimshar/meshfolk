import { describe, expect, it } from 'vitest';

import { parseThemePreference } from '@/theme/schemePreference';

import {
  aiCopy,
  appearanceSegments,
  breakChoices,
  breakEnd,
  breakLine,
  countValue,
  deleteAccountCopy,
  exportFileName,
  hasPassword,
  nameChange,
  onBreak,
  suspendedCopy,
  untilWords,
} from './model';

/** A Wednesday afternoon. */
const now = new Date(2026, 11, 23, 17, 20);
const later = (days: number, hour = 17, minute = 20) => new Date(2026, 11, 23 + days, hour, minute).toISOString();

describe('Take a break', () => {
  it('ends a day or a week from now, and a picked day in its morning', () => {
    expect(breakEnd('day', null, now)).toEqual(new Date(2026, 11, 24, 17, 20));
    expect(breakEnd('week', null, now)).toEqual(new Date(2026, 11, 30, 17, 20));
    expect(breakEnd('date', '2027-01-03', now)).toEqual(new Date(2027, 0, 3, 8, 0));
    expect(breakEnd('date', null, now)).toBeNull();
  });

  it('says when each choice ends, the last one once a day is picked', () => {
    expect(breakChoices(null, now)).toEqual([
      { key: 'day', label: 'A day', description: 'Until 5:20 PM tomorrow' },
      { key: 'week', label: 'A week', description: 'Until 5:20 PM Dec 30' },
      { key: 'date', label: 'Until a day I pick' },
    ]);
    expect(breakChoices('2026-12-28', now)[2].description).toBe('Until 8:00 AM Dec 28');
  });

  it('is off without an end, and once the end has passed', () => {
    expect(onBreak(undefined, now)).toBeNull();
    const line = 'Pause all of these for a while';
    expect(breakLine(undefined, now)).toBe(line);
    expect(breakLine({ paused_until: null }, now)).toBe(line);
    expect(breakLine({ paused_until: later(0, 17, 19) }, now)).toBe(line);
  });

  it('names the day it ends, and on that day the time', () => {
    expect(breakLine({ paused_until: later(1) }, now)).toBe('Quiet until tomorrow');
    expect(breakLine({ paused_until: later(3) }, now)).toBe('Quiet until Saturday');
    expect(breakLine({ paused_until: new Date(2027, 0, 3, 8).toISOString() }, now)).toBe('Quiet until Jan 3, 2027');
    expect(breakLine({ paused_until: later(0, 18, 5) }, now)).toBe('Quiet until 6:05 PM');
    expect(untilWords(later(0, 18, 5), now)).toBe('until 6:05 PM');
  });
});

describe('rows', () => {
  it('counts people, and says nothing for nobody', () => {
    expect(countValue(undefined)).toBeUndefined();
    expect(countValue(0)).toBeUndefined();
    expect(countValue(2)).toBe('2');
  });

  it('offers a new password only to an account that has one', () => {
    expect(hasPassword({ app_metadata: { provider: 'email', providers: ['email'] } })).toBe(true);
    expect(hasPassword({ app_metadata: { provider: 'google', providers: ['google', 'email'] } })).toBe(true);
    expect(hasPassword({ app_metadata: { provider: 'apple', providers: ['apple'] } })).toBe(false);
    expect(hasPassword({ app_metadata: { provider: 'email' } })).toBe(true);
    expect(hasPassword(null)).toBe(false);
  });

  it('has Light, Dark and System, each a preference the theme knows', () => {
    expect(appearanceSegments.map((s) => s.label)).toEqual(['Light', 'Dark', 'System']);
    for (const { key } of appearanceSegments) expect(parseThemePreference(key)).toBe(key);
  });
});

describe('a new first name', () => {
  it('is saved without spaces around it, asked for when it is missing, and left alone when it is the old one', () => {
    expect(nameChange('Ann', '  Anna  Lena ')).toEqual({ save: 'Anna Lena' });
    expect(nameChange('Ann', '   ')).toBe('missing');
    expect(nameChange('Ann', ' Ann ')).toBe('same');
    // Another spelling is another name.
    expect(nameChange('Ann', 'ann')).toEqual({ save: 'ann' });
  });
});

describe('words', () => {
  it('names a download by its day', () => {
    expect(exportFileName('page', '2026-12-24')).toBe('meshfolk-data-2026-12-24.html');
    expect(exportFileName('file', '2026-12-24')).toBe('meshfolk-data-2026-12-24.json');
  });

  it('says what stays after the account is gone, not only what goes', () => {
    expect(deleteAccountCopy.goes.length).toBeGreaterThan(2);
    expect(deleteAccountCopy.stays).toHaveLength(2);
  });

  it('never shows a suspended person an address that is not filled in', () => {
    expect(suspendedCopy.next).not.toMatch(/[[\]]/);
    expect(suspendedCopy.next).toContain('You can still sign out or delete your account.');
  });

  it('names who gets a request to the AI helper', () => {
    expect(aiCopy.to).toContain('OpenRouter');
  });
});
