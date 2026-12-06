// Meet on a short window: the whole Scan button above the tab bar when Meet opens. Pure, so it
// is tested at the frame sizes (meetLayout.test.ts); useMeetLayout.ts feeds it.
//
// The frame (Meet.html): top padding 64, the title, 40px, the code (the peeker 38px above a
// 240px square, the timer row 16px under it, 20 tall), 40px, Scan. With the one-line title
// Scan ends at 554: a window of 662 or more keeps the frame exactly (Scan 16px, space-4,
// above the tab bar, which ends 28px above the bottom and is 64 tall). A shorter window takes
// the room in this order, each down to its floor:
// 1. the top padding, to `minTop` (24 from the window's edge, 16 under a status bar);
// 2. the two 40px gaps, to `minGap` (24, space-6);
// 3. the code, to `minCode` (layout.meetCodeMin, 192).
// What is still missing then (`overflow`) scrolls: the content ends 16px above the tab bar.
// The title is measured (the first-run title and line take more room); the timer row is not,
// so a two-line error line there (320 wide) makes the content 12px taller and it scrolls.

/** Meet.html: the top padding and the two gaps (title to code, code to Scan). */
export const MEET_TOP = 64;
export const MEET_GAP = 40;
/** The frame's code (QRFrame and LiveCode: 240). */
export const MEET_CODE = 240;
/** LiveCode and QRFrame around the square: the peeker over it (64 tall, 26 behind the code). */
export const CODE_ABOVE = 64 - 26;
/** Under the square: 16px, then the timer row (LiveCode's TIMER_ROW, 20). */
export const CODE_BELOW = 16 + 20;
/** The title before it is measured: one display line (40). The first-run line: one body line (24). */
export const MEET_TITLE = 40;
export const MEET_SUBTITLE = 24;

export type MeetLayout = {
  /** Top padding as a frame value (Screen `top`). */
  top: number;
  /** Each of the two gaps. */
  gap: number;
  /** The code's side (QRFrame and LiveCode `size`). */
  code: number;
  /** Pixels that still do not fit: the content scrolls this far. 0 when Scan fits. */
  overflow: number;
};

export function meetLayout(i: {
  /** Where Scan may end at most, measured like `top` (frame values from the screen's top). */
  scanEnd: number;
  /** The title and, on first run, its line under it: their height with the 8px between. */
  header: number;
  /** Scan's height (Button, space-14). */
  scan: number;
  minTop: number;
  minGap: number;
  minCode: number;
}): MeetLayout {
  const out: MeetLayout = { top: MEET_TOP, gap: MEET_GAP, code: MEET_CODE, overflow: 0 };
  const end = MEET_TOP + i.header + 2 * MEET_GAP + CODE_ABOVE + MEET_CODE + CODE_BELOW + i.scan;
  let short = Math.ceil(end - i.scanEnd);
  if (short <= 0) return out;
  const fromTop = Math.min(short, Math.max(0, Math.floor(MEET_TOP - i.minTop)));
  out.top -= fromTop;
  short -= fromTop;
  const perGap = Math.min(Math.ceil(short / 2), MEET_GAP - i.minGap);
  out.gap -= perGap;
  short -= 2 * perGap;
  const fromCode = Math.min(Math.max(0, short), MEET_CODE - i.minCode);
  out.code -= fromCode;
  short -= fromCode;
  out.overflow = Math.max(0, short);
  return out;
}
