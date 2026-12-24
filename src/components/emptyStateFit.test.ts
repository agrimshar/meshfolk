import { describe, expect, it } from 'vitest';

import { figureHeight } from './emptyStateFit';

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
