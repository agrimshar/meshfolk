import { describe, expect, it } from 'vitest';

import { atTime, chatTime, chatTimeSpoken, clockLabel, timeAndDay } from './clock';

// Saturday 5 December 2026, 15:00 UTC (tests run in UTC).
const NOW = '2026-12-05T15:00:00Z';

describe('the one clock of the app', () => {
  it('follows the clock of the device', () => {
    expect(clockLabel('2026-12-05T21:41:00Z', true)).toBe('9:41 PM');
    expect(clockLabel('2026-12-05T21:41:00Z', false)).toBe('21:41');
    expect(clockLabel('2026-12-05T00:05:00Z', true)).toBe('12:05 AM');
    expect(clockLabel('2026-12-05T00:05:00Z', false)).toBe('00:05');
  });

  it('says when something may happen again, with its day', () => {
    expect(atTime('2026-12-05T22:22:00Z', NOW, true)).toBe('at 10:22 PM');
    expect(atTime('2026-12-05T22:22:00Z', NOW, false)).toBe('at 22:22');
    expect(atTime('2026-12-06T09:40:00Z', NOW, true)).toBe('tomorrow at 9:40 AM');
    expect(atTime('2026-12-09T09:40:00Z', NOW, true)).toBe('on Wednesday at 9:40 AM');
    expect(atTime('2026-12-12T09:40:00Z', NOW, false)).toBe('next Saturday at 09:40');
    expect(atTime('2026-12-20T09:40:00Z', NOW, true)).toBe('on Dec 20 at 9:40 AM');
  });

  it('says until when, with its day', () => {
    expect(timeAndDay('2026-12-05T21:40:00Z', NOW, true)).toBe('9:40 PM today');
    expect(timeAndDay('2026-12-06T02:40:00Z', NOW, false)).toBe('02:40 tomorrow');
    expect(timeAndDay('2026-12-08T02:40:00Z', NOW, true)).toBe('2:40 AM Dec 8');
  });

  it('in the Chats list is the clock today, then the day, then the date', () => {
    expect(chatTime('2026-12-05T09:05:00Z', NOW, false)).toBe('09:05');
    expect(chatTime('2026-12-03T09:05:00Z', NOW, true)).toBe('Thu');
    expect(chatTimeSpoken('2026-12-03T09:05:00Z', NOW, true)).toBe('Thursday');
    expect(chatTime('2026-11-20T09:05:00Z', NOW, true)).toBe('Nov 20');
  });
});
