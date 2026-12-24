import { describe, expect, it } from 'vitest';

import { homeLayout, type HomeInput } from './homeLayout';

const screen = (over: Partial<HomeInput>): HomeInput => ({ height: 844, barBottom: 112, rowBottom: 108, labelLine: 20, largeText: false, ...over });

describe('homeLayout: the next step never covers a face', () => {
  it('keeps the room for a step of three lines over the tab bar, on every phone', () => {
    expect(homeLayout(screen({}))).toEqual({ row: 72, lines: 3, insets: { top: 112, bottom: 180 } });
    expect(homeLayout(screen({ height: 667 }))).toMatchObject({ row: 72, lines: 3 });
    expect(homeLayout(screen({ height: 568 }))).toMatchObject({ row: 72, lines: 3 });
  });

  it('gives the map its room back in a very short window', () => {
    expect(homeLayout(screen({ height: 540 }))).toEqual({ row: 56, lines: 2, insets: { top: 112, bottom: 164 } });
  });

  it('at twice the text: three lines of 40px, or two on a short screen', () => {
    const large = { barBottom: 136, labelLine: 40, largeText: true };
    expect(homeLayout(screen(large))).toEqual({ row: 132, lines: 3, insets: { top: 136, bottom: 240 } });
    expect(homeLayout(screen({ ...large, height: 568 }))).toMatchObject({ row: 92, lines: 2 });
  });
});
