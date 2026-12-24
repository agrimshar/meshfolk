import { describe, expect, it, vi } from 'vitest';

import { answerBefore, answerByLine, closesLine, closesOn, dayBefore, nextDeadline } from './when';

// Saturday 5 December 2026, 15:00 UTC (tests run in UTC).
const NOW = new Date('2026-12-05T15:00:00Z');

describe('the one clock of an ask, in words', () => {
  it('names the day while there are days', () => {
    expect(answerByLine('2026-12-09T14:00:00Z', NOW)).toBe('Answer by Wednesday');
    expect(answerByLine('2026-12-06T01:00:00Z', NOW)).toBe('Answer by tomorrow');
    expect(closesLine('2026-12-10T14:00:00Z', NOW)).toBe('Closes Thursday.');
    expect(answerBefore('2026-12-09T14:00:00Z', NOW)).toBe('by Wednesday');
  });

  it('a week from today is never taken for today', () => {
    expect(closesLine('2026-12-12T14:58:00Z', NOW)).toBe('Closes next Saturday.');
  });

  it('counts the hour on the last day', () => {
    expect(answerByLine('2026-12-05T21:40:00Z', NOW)).toBe('Answer by 9:40 PM today');
    expect(answerBefore('2026-12-05T21:40:00Z', NOW)).toBe('before 9:40 PM');
    expect(closesLine('2026-12-05T21:40:00Z', NOW)).toBe('Closes today at 9:40 PM.');
  });

  it('says the hour on the clock the phone shows', async () => {
    vi.resetModules();
    const format = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([{ type: 'hour', value: '21' }]);
    const fresh = await import('./when');
    expect(fresh.answerByLine('2026-12-05T21:40:00Z', NOW)).toBe('Answer by 21:40 today');
    expect(fresh.answerBefore('2026-12-05T21:40:00Z', NOW)).toBe('before 21:40');
    expect(fresh.closesLine('2026-12-05T21:40:00Z', NOW)).toBe('Closes today at 21:40.');
    format.mockRestore();
  });

  it('fits after "closes"', () => {
    const on = (t: string) => closesOn(t, NOW);
    expect(['2026-12-05T21:00:00Z', '2026-12-06T09:00:00Z', '2026-12-10T09:00:00Z', '2026-12-12T09:00:00Z', '2026-12-20T09:00:00Z'].map(on)).toEqual([
      'today',
      'tomorrow',
      'on Thursday',
      'next Saturday',
      'on Dec 20',
    ]);
  });

  it('fits after "Asked"', () => {
    expect(['2026-12-05T09:00:00Z', '2026-12-04T09:00:00Z', '2026-11-20T09:00:00Z', '2025-11-20T09:00:00Z'].map((t) => dayBefore(t, NOW))).toEqual([
      'today',
      'Friday',
      'Nov\u00a020',
      'Nov\u00a020,\u00a02025',
    ]);
  });

  it('finds the next one that passes, and none among the past', () => {
    expect(nextDeadline(['2026-12-05T14:00:00Z', null, '2026-12-07T00:00:00Z', '2026-12-06T00:00:00Z'], NOW)).toBe(Date.parse('2026-12-06T00:00:00Z'));
    expect(nextDeadline(['2026-12-05T14:00:00Z', null], NOW)).toBeNull();
  });
});
