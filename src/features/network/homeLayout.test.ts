import { describe, expect, it } from 'vitest';

import { firstMap, homeLayout, type HomeInput } from './homeLayout';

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

it('before the first person: the map gives way on a phone on its side, so the button stands over the tab bar', () => {
  // Title 34, 16 over the button, the button 56, and what the tab bar takes with its margin 108.
  const words = (height: number) => height - 40 - firstMap(height);
  expect(words(390)).toBeGreaterThanOrEqual(34 + 16 + 56 + 108);
  expect(firstMap(568)).toBe(firstMap(844));
});
