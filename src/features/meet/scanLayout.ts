// Where things go on Scan (F11), from the screen box. Pure, so it is tested at the frame sizes.
//
// - The top bar (Close, flashlight) is 48px tall at the frame's top padding.
// - The hole: side min(width - 64, 360), never taller than the room between the title and the
//   foot; centred across; its centre at 45% of the height ("slightly above the middle"), moved
//   down if the title would not fit above it, up if the foot would not fit below.
// - The title ("Point at their code.") ends 16px above the hole. The foot (caption, 16px, the
//   Show my code pill) starts 16px below it. Where the caption would leave a hole smaller than
//   SCAN_LEAST_SIDE (large text on a small phone), the caption goes: aiming matters more.
export const SCAN_BAR = 48;
export const SCAN_GAP = 16;
export const SCAN_SIDE_MARGIN = 32;
export const SCAN_MAX_SIDE = 360;
export const SCAN_LEAST_SIDE = 200;
export const SCAN_CENTRE = 0.45;
/** Before the first measure: the display line (40), the caption line (16) and the pill (48). */
export const SCAN_TITLE_HEIGHT = 40;
export const SCAN_CAPTION_HEIGHT = 16;
export const SCAN_PILL_HEIGHT = 48;

export type ScanLayout = {
  hole: { x: number; y: number; side: number };
  titleTop: number;
  footTop: number;
  /** Is there room for the caption? */
  caption: boolean;
};

export function scanLayout(i: {
  width: number;
  height: number;
  /** Top padding with the device inset (frame.top(56)). */
  top: number;
  /** Bottom padding with the device inset (frame.bottom(40)). */
  bottom: number;
  titleHeight: number;
  captionHeight: number;
  pillHeight: number;
}): ScanLayout {
  const minTop = i.top + SCAN_BAR + SCAN_GAP + i.titleHeight + SCAN_GAP;
  const fit = (foot: number) => {
    const maxBottom = i.height - i.bottom - foot - SCAN_GAP;
    const side = Math.max(0, Math.floor(Math.min(i.width - 2 * SCAN_SIDE_MARGIN, SCAN_MAX_SIDE, maxBottom - minTop)));
    return { maxBottom, side };
  };
  const whole = fit(i.captionHeight + SCAN_GAP + i.pillHeight);
  const caption = whole.side >= SCAN_LEAST_SIDE;
  const { maxBottom, side } = caption ? whole : fit(i.pillHeight);
  const centred = Math.round(i.height * SCAN_CENTRE - side / 2);
  const y = Math.max(minTop, Math.min(centred, maxBottom - side));
  const x = Math.round((i.width - side) / 2);
  return { hole: { x, y, side }, titleTop: y - SCAN_GAP - i.titleHeight, footTop: y + side + SCAN_GAP, caption };
}
