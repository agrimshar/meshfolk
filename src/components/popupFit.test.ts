import { describe, expect, it } from 'vitest';

import { footerIsPinned, MIN_READABLE } from './popupFit';

describe('footerIsPinned', () => {
  it('holds before anything is measured', () => {
    expect(footerIsPinned(0, 0)).toBe(true);
    expect(footerIsPinned(-16, 144)).toBe(true);
  });

  it('holds two buttons on the smallest phone, also at 200% text', () => {
    expect(footerIsPinned(552, 144)).toBe(true);
    expect(footerIsPinned(552, 280)).toBe(true);
  });

  it('lets go when less than four lines would show above the buttons', () => {
    // 320 by 568 with a 253px keyboard and wrapped buttons.
    expect(footerIsPinned(299, 280)).toBe(false);
    expect(footerIsPinned(144 + MIN_READABLE, 144)).toBe(true);
    expect(footerIsPinned(143 + MIN_READABLE, 144)).toBe(false);
  });
});
