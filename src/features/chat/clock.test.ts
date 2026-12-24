import { describe, expect, it } from 'vitest';

import { chatTime, chatTimeSpoken, clockLabel } from './clock';

const NOW = '2026-12-05T15:00:00Z';

describe('times in a chat', () => {
  it('follow the clock of the device', () => {
    expect(clockLabel('2026-12-05T21:41:00Z', true)).toBe('9:41 PM');
    expect(clockLabel('2026-12-05T21:41:00Z', false)).toBe('21:41');
  });

  it('are the clock today, then the day, then the date', () => {
    expect(chatTime('2026-12-05T09:05:00Z', NOW, false)).toBe('09:05');
    expect(chatTime('2026-12-03T09:05:00Z', NOW, true)).toBe('Thu');
    expect(chatTimeSpoken('2026-12-03T09:05:00Z', NOW, true)).toBe('Thursday');
    expect(chatTime('2026-11-20T09:05:00Z', NOW, true)).toBe('Nov 20');
  });
});
