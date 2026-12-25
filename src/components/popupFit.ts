// Whether a popup's buttons stay put while the rest of the card scrolls. Pure.

/** The least of the title and body that must show above the buttons: about four lines. */
export const MIN_READABLE = 120;

/**
 * True while the footer leaves room to read above it. False when it does not (a keyboard up on
 * a small phone, two wrapped buttons at 200% text): then it scrolls with the rest. Before
 * anything is measured (`room` 0) it is true, the usual case.
 */
export function footerIsPinned(room: number, footer: number): boolean {
  return room <= 0 || room - footer >= MIN_READABLE;
}
