// How large my code is on Meet. Pure, so it is tested at the frame sizes (meetLayout.test.ts);
// useMeetLayout.ts feeds it.
//
// From the top: the title (and at times a line under it), the monster looking over the code, the
// code, its timer. At the foot, always in view: Scan, 16px above the tab bar. The code takes the
// width between them up to MEET_CODE_MAX, because the larger it is the sooner a camera reads it.
// What is left over stands around the code, so it sits in the middle of its room.
//
// Where that would leave less than `minCode` (a phone on its side in a browser, a page zoomed to
// 200%, large text) the code comes first, whole, over the tab bar: a code that Scan or the bar cuts
// cannot be read. Scan stands beside it where the width allows, else under it, and the words after
// that; they scroll.

/** Larger than this reads no faster at arm's length, and the screen has nothing else to look at. */
export const MEET_CODE_MAX = 340;
/** The room over and under the code with its monster and timer. */
export const MEET_GAP = 16;
/** Over and under the code where there is no room for more. */
const LEAST_GAP = 8;
/** Smaller than this no camera reads it, whatever the zoom: then the page scrolls past it. */
export const MEET_CODE_LEAST = 96;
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
  /** From the top of the title to the bottom of the window. */
  height: number;
  /** The title, and the line under it with the 8px between. */
  header: number;
  /** Scan, and the line over it where there is one. */
  foot: number;
  /** Under Scan: its 16px and the tab bar. */
  footBottom: number;
  minCode: number;
  /** What Scan needs beside the code. */
  scanWidth: number;
}): { code: number; /** Where Scan is: at the foot of the screen, or in the page, which then scrolls. */ scan: 'foot' | 'beside' | 'under' } {
  const most = Math.min(i.width, MEET_CODE_MAX);
  const room = i.height - i.foot - i.footBottom - i.header - CODE_BELOW;
  // The code and the monster over it share what is left.
  let code = Math.min(most, Math.floor((room - 2 * MEET_GAP) / (1 + PEEKER * (1 - PEEKER_BEHIND))));
  while (code > i.minCode && code + peeker(code).above > room - 2 * MEET_GAP) code -= 1;
  if (code >= i.minCode) return { code, scan: 'foot' };
  // The gaps give way before the code does.
  if (i.minCode <= most && i.minCode + peeker(i.minCode).above <= room - 2 * LEAST_GAP) return { code: i.minCode, scan: 'foot' };
  const inView = i.height - (i.footBottom - MEET_GAP);
  // With its timer where that fits; else the square alone.
  const first = Math.max(inView - CODE_BELOW - LEAST_GAP, Math.min(i.minCode, inView - 2 * LEAST_GAP));
  const largest = Math.max(MEET_CODE_LEAST, Math.min(most, first));
  const besideScan = i.width - MEET_GAP - i.scanWidth;
  return besideScan >= Math.min(i.minCode, largest) ? { code: Math.min(largest, besideScan), scan: 'beside' } : { code: largest, scan: 'under' };
}

/** From the code down to Scan at the foot: the timer, and half of what is left over. */
export function roomOverScan(i: { height: number; header: number; foot: number; footBottom: number }, code: number): number {
  const left = i.height - i.foot - i.footBottom - i.header - CODE_BELOW - peeker(code).above - code;
  return CODE_BELOW + Math.floor(left / 2);
}

/**
 * How far a toast over Scan gives up its `gap`, so that it does not lie on the code: a dark edge at the
 * code's white margin, and no camera reads it, just when the next person holds up their phone.
 */
export const toastCloser = (room: number, toast: number, gap: number): number => Math.min(gap, Math.max(0, toast + gap - room));
