import { describe, expect, it } from 'vitest';

import { SENTENCE_CONTENT, SENTENCE_FIGURE, SENTENCE_FIGURE_MIN, sentenceFigureHeight } from './sentenceLayout';

// The scroll area: the window less Screen top 56, bottom 40, the 16px gap and Continue (56).
const room = (windowHeight: number) => windowHeight - 56 - 40 - 16 - 56;

describe('sentenceFigureHeight', () => {
  it('keeps the drawn figure where the step fits', () => {
    expect(SENTENCE_CONTENT).toBe(476);
    expect(sentenceFigureHeight(room(844))).toBe(SENTENCE_FIGURE);
    expect(sentenceFigureHeight(room(667))).toBe(SENTENCE_FIGURE);
    expect(sentenceFigureHeight(room(644))).toBe(SENTENCE_FIGURE);
  });
  it('takes the missing room from the figure on a short window', () => {
    expect(sentenceFigureHeight(room(568))).toBe(56);
    expect(sentenceFigureHeight(room(553))).toBe(41);
    // The content then fits the scroll area exactly.
    expect(SENTENCE_CONTENT - SENTENCE_FIGURE + sentenceFigureHeight(room(568))).toBe(room(568));
  });
  it('stops at the floor; the rest scrolls', () => {
    expect(sentenceFigureHeight(room(480))).toBe(SENTENCE_FIGURE_MIN);
    expect(sentenceFigureHeight(0)).toBe(SENTENCE_FIGURE_MIN);
  });
});
