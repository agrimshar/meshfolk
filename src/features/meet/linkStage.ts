// How tall the picture on the page of a scanned code may be. Pure (linkStage.test.ts).
//
// Many people meet Meshfolk here, in a browser whose bars leave a short window (an iPhone SE in
// Safari shows about 550px). The ways in must be in view without scrolling, so the picture takes
// the room that the words and the buttons leave, and goes where that is too little.

/** Larger says nothing more, and would touch the sides of a 390 wide phone. */
export const PICTURE_MAX = 232;
/** Smaller is a smudge. */
export const PICTURE_MIN = 80;
/** Over and under the picture, at least. */
export const PICTURE_GAP = 16;

/** `room`: the window without the page's padding. `rest`: the logo, the words and the buttons. */
export function pictureHeight(room: number, rest: number): number {
  const left = Math.floor(room - rest - 2 * PICTURE_GAP);
  return left < PICTURE_MIN ? 0 : Math.min(PICTURE_MAX, left);
}
