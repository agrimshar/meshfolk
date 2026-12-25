import { describe, expect, it } from 'vitest';

import { PICTURE_MAX, pictureHeight } from './linkStage';

/** Top and bottom padding with the logo; title, words, the tick, two buttons and the rules. */
const JOIN = 408 + 36;

describe('the picture on the page of a scanned code', () => {
  it('a phone in the app: as large as it gets', () => {
    expect(pictureHeight(844 - 56 - 32, 300)).toBe(PICTURE_MAX);
  });
  it('Safari with its bars: what the ways in leave', () => {
    const height = pictureHeight(664 - 48, JOIN);
    expect(height).toBe(140);
    expect(height + JOIN).toBeLessThan(664 - 48);
  });
  it('a small phone: no picture before a button leaves the window', () => {
    expect(pictureHeight(568 - 48, JOIN)).toBe(0);
    expect(pictureHeight(300, 700)).toBe(0);
  });
});
