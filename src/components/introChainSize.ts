// The size of IntroChain (.mf-chain--lg): three discs joined by two links. Under
// `layout.compactWidth` the discs are 48px instead of 64, so on a 320px phone the chain
// (200px) clears the popup's close button (fixes the × on the "?" in the Ask popup). Pure
// numbers, so a unit test can check the fit at every window width.

/** Disc diameter: 64 (Avatar "chain", .mf-chain--lg); 48 on a narrow screen (Avatar "md"). */
export const CHAIN_FACE = { full: 64, narrow: 48 } as const;

/** .mf-chain__link: 28px wide. */
export const CHAIN_LINK = 28;

/** The disc diameter for a window this wide. */
export function chainFace(windowWidth: number, compactWidth: number): number {
  return windowWidth < compactWidth ? CHAIN_FACE.narrow : CHAIN_FACE.full;
}

/** The whole chain: three discs and two links, no gap. 248 at full size, 200 narrow. */
export function chainWidth(face: number): number {
  return 3 * face + 2 * CHAIN_LINK;
}
