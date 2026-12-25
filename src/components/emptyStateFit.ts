// How tall the picture of an empty state may be, and where it stands. Pure.

const HEIGHTS = [170, 110, 80] as const;

/** The picture stands this far under the header of every screen, so it does not jump between them. */
const TOP = 72;

/**
 * The tallest picture that leaves the words and the buttons in view: 170 as drawn, 110 or 80 on a
 * short phone or at large text, 0 (none) when even that would push a button off the screen.
 * `room`: what shows, less the padding for the bar over its foot. `words`: title, body and buttons.
 */
export function figureHeight(room: number, words: number): number {
  return HEIGHTS.find((height) => height + words <= room) ?? 0;
}

/** How far down the picture starts: the same everywhere, less where that would push the last button under the bar. */
export function figureTop(room: number, content: number): number {
  return Math.max(0, Math.min(TOP, (room - content) / 2));
}
