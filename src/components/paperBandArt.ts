/**
 * Path data of the torn band (frame 2.5, 2.4, 2.6: the path filled #CFCBA9 that starts
 * `M0 -20H390V181.9`). Design units: 390 wide, the torn edge at y 164.9 to 188.6, and at
 * the horizontal centre (x 195) y 178.3. The top is moved to -400 so a pull-down on iOS
 * shows band, not ground.
 */
export const BAND_WIDTH = 390;
export const BAND_TOP = -400;
/** y of the torn edge at x 195. PaperBand moves the art so this lands on `tearY`. */
export const BAND_EDGE_MID_Y = 178.3;
/** The lowest point of the edge, below `BAND_EDGE_MID_Y`: 188.6 - 178.3, rounded up. */
export const BAND_EDGE_DROP = 11;

export const BAND_PATH =
  'M0 -400H390V181.9L380.2 186.8L370.5 188.6L360.8 186.7L351 182.3L341.2 177.7L331.5 174.7L321.8 173.4L312 172.6L302.2 171.2L292.5 169.1L282.8 167.6L273 168.5L263.2 172.5L253.5 178.7L243.8 184.4L234 187.4L224.2 186.9L214.5 184L204.8 180.6L195 178.3L185.2 177L175.5 175.6L165.8 173L156 169.4L146.2 166.4L136.5 166L126.8 169.3L117 175.2L107.2 181.2L97.5 185L87.8 185.7L78 184.3L68.2 182.4L58.5 181.2L48.8 180.6L39 179.2L29.2 175.9L19.5 171.1L9.8 166.6L0 164.9V-400Z';

/** Slope of the hatch lines (the frame's lines rise 0.68 per unit to the right) and their vertical step. */
const HATCH_SLOPE = 0.68;
const HATCH_STEP = 7.6;

/**
 * The hatch: straight parallel lines at the frame's angle and spacing (the frame's own
 * 61 wavy strokes are 33 KB), from y -400 to the torn edge, in one path. The band's
 * shape clips them.
 */
export const HATCH_PATH = (() => {
  const parts: string[] = [];
  const to = 190 + HATCH_SLOPE * BAND_WIDTH;
  for (let c = BAND_TOP; c <= to; c += HATCH_STEP) {
    const y0 = (c + HATCH_SLOPE * 5).toFixed(1);
    const y1 = (c - HATCH_SLOPE * (BAND_WIDTH + 5)).toFixed(1);
    parts.push(`M-5 ${y0}L${BAND_WIDTH + 5} ${y1}`);
  }
  return parts.join('');
})();
