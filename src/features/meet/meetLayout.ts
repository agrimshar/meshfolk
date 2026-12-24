// How large my code is on Meet. Pure, so it is tested at the frame sizes (meetLayout.test.ts);
// useMeetLayout.ts feeds it.
//
// From the top: the title (and at times a line under it), the monster looking over the code, the
// code, its timer. At the foot, always in view: Scan, 16px above the tab bar. The code takes the
// width between them up to MEET_CODE_MAX, because the larger it is the sooner a camera reads it, and
// never less than `minCode`: then the part above Scan scrolls. What is left over stands around the
// code, so it sits in the middle of its room.

/** Larger than this reads no faster at arm's length, and the screen has nothing else to look at. */
export const MEET_CODE_MAX = 340;
/** The least room over and under the code with its monster and timer. */
export const MEET_GAP = 16;
/** Under the square: 16px, then the timer row (20). */
export const CODE_BELOW = 16 + 20;
/** The title before it is measured: one display line (40). A line under it: one body line (24). */
export const MEET_TITLE = 40;
export const MEET_SUBTITLE = 24;

/** The monster keeps the frame's proportions (Meet.html: 64 tall on a 240 code, 26 of it behind). */
const PEEKER = 64 / 240;
const PEEKER_BEHIND = 26 / 64;

/** Its height, and how much of that looks over the code. */
export function peeker(code: number): { height: number; above: number } {
  const height = Math.round(code * PEEKER);
  return { height, above: Math.round(height * (1 - PEEKER_BEHIND)) };
}

export function meetLayout(i: {
  /** Between the sides. */
  width: number;
  /** From the top of the title to the top of the foot. */
  room: number;
  /** The title, and the line under it with the 8px between. */
  header: number;
  minCode: number;
}): { code: number; /** The part above Scan has to scroll. */ scrolls: boolean } {
  const most = Math.min(i.width, MEET_CODE_MAX);
  const left = i.room - i.header - 2 * MEET_GAP - CODE_BELOW;
  // The code and the monster over it share what is left.
  let code = Math.min(most, Math.floor(left / (1 + PEEKER * (1 - PEEKER_BEHIND))));
  while (code > i.minCode && code + peeker(code).above > left) code -= 1;
  return code >= i.minCode ? { code, scrolls: false } : { code: Math.min(most, i.minCode), scrolls: true };
}
