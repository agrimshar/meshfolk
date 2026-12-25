// Where the map of my people stands between the search bar and the row over the tab bar, in which
// "All people" and the next step are. The row keeps the room for a step whether there is one or
// not, so nobody on the map moves when a step comes or goes, and a step never lies on a face. Pure.

/** The map gives a line of its room to the row as long as it keeps this much itself. */
const SMALL_MAP = { usual: 270, largeText: 390 } as const;
/** StepCard: 6px over and under its words; as tall as a press target, and 8px more, at least. */
const WORDS_PAD = 12;
const ROW_MIN = 56;

/** The least the map keeps for you and the place of the first person; the words under it scroll before that. */
const FIRST_MAP = 176;
/** A phone on its side: the place stands beside you, and "Show my code" over the tab bar. */
const FIRST_MAP_LOW = { under: 480, map: 112 } as const;

export const firstMap = (height: number): number => (height < FIRST_MAP_LOW.under ? FIRST_MAP_LOW.map : FIRST_MAP);

export type HomeInput = {
  /** Of the screen. */
  height: number;
  /** The bottom edge of the closed search bar. */
  barBottom: number;
  /** How far from the bottom of the screen the row stands, and one line of a small label. */
  rowBottom: number;
  labelLine: number;
  largeText: boolean;
};

export type HomeLayout = {
  /** The height of the row. What stands in it, stands at its foot. */
  row: number;
  /** Lines for the words of a step: at 2, its title alone. */
  lines: 2 | 3;
  /** What the map keeps clear, from the top and the bottom of the screen. */
  insets: { top: number; bottom: number };
};

export function homeLayout({ height, barBottom, rowBottom, labelLine, largeText }: HomeInput): HomeLayout {
  const rowFor = (lines: number) => Math.max(ROW_MIN, lines * labelLine + WORDS_PAD);
  const map = height - barBottom - rowBottom;
  const lines = map - rowFor(3) >= (largeText ? SMALL_MAP.largeText : SMALL_MAP.usual) ? 3 : 2;
  const row = rowFor(lines);
  return { row, lines, insets: { top: barBottom, bottom: rowBottom + row } };
}
