// How tall the picture of an empty state may be. Pure.

const HEIGHTS = [170, 110, 80] as const;

/**
 * The tallest picture that leaves the words and the buttons in view: 170 as drawn, 110 or 80 on a
 * short phone or at large text, 0 (none) when even that would push a button off the screen.
 * `room`: what shows, less the padding for the bar over its foot. `words`: title, body and buttons.
 */
export function figureHeight(room: number, words: number): number {
  return HEIGHTS.find((height) => height + words <= room) ?? 0;
}
