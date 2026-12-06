// The sentence step on a short window: the whole field, its mic (at the field's bottom right)
// and the line under it show above Continue when the step opens. Pure, so it is tested at the
// frame sizes (sentenceLayout.test.ts); SentenceScreen feeds it.
//
// The step as drawn: Screen top 56 and bottom 40. In the scroll area: Back and "Step 2 of 3"
// (48), 16px, the bubble figure (132), 16px, the two-line title (80), 32px, the four-row field
// (128), 8px, the hint (16): 476. Under it, pinned: 16px and Continue (56). A window 644 tall
// or more keeps that exactly. A shorter window takes the missing room from the figure, down
// to SENTENCE_FIGURE_MIN; what is still missing scrolls.

/** The bubble figure as drawn. */
export const SENTENCE_FIGURE = 132;
/** The figure never gets smaller than this. */
export const SENTENCE_FIGURE_MIN = 40;
/** The scroll area's content with the figure as drawn. */
export const SENTENCE_CONTENT = 48 + 16 + SENTENCE_FIGURE + 16 + 80 + 32 + 128 + 8 + 16;

/** The figure's height for a scroll area `room` px tall (with no keyboard up). */
export function sentenceFigureHeight(room: number): number {
  const short = Math.ceil(SENTENCE_CONTENT - room);
  if (!(short > 0)) return SENTENCE_FIGURE;
  return Math.max(SENTENCE_FIGURE_MIN, SENTENCE_FIGURE - short);
}
