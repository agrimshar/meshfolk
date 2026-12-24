import { describe, expect, it } from 'vitest';

import { figureHeight, figureTop } from './emptyStateFit';

describe('figureHeight', () => {
  it('is the drawn size when there is room', () => {
    expect(figureHeight(560, 180)).toBe(170);
    expect(figureHeight(350, 180)).toBe(170);
  });

  it('gives way to the words, then goes', () => {
    expect(figureHeight(300, 180)).toBe(110);
    expect(figureHeight(270, 180)).toBe(80);
    expect(figureHeight(259, 180)).toBe(0);
    expect(figureHeight(200, 300)).toBe(0);
  });
});

describe('figureTop', () => {
  it('is the same on every screen with room for it', () => {
    expect(figureTop(620, 390)).toBe(72);
    expect(figureTop(552, 390)).toBe(72);
    expect(figureTop(900, 200)).toBe(72);
  });

  it('halves what is left on a short screen, and is never above the top', () => {
    expect(figureTop(400, 360)).toBe(20);
    expect(figureTop(300, 360)).toBe(0);
  });
});
