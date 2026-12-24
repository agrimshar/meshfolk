// The 20 pictures two phones show each other after a bump (SignScene draws them). Order is the
// contract: the server sends a scene from 0 to 19, and both phones, whatever their version, must
// show the same one. Never reorder or replace one (signScenes.test.ts).
//
// Told apart by their shape alone (each has a name that no other could be mistaken for), so colour
// is never the only difference. Drawn on 200 by 160, back to front.

/** The palette of the monsters: tints on paper, one ink line. */
export type SignFill = 'cream' | 'mist' | 'fog' | 'tan' | 'peach' | 'pine' | 'slate' | 'ink';

/** `line` 0: no outline. Without a `fill` it is a line only. */
export type SignPart = { d: string; fill?: SignFill; line?: number };

export type SignSceneData = {
  /** Said by a screen reader: "a teapot". */
  name: string;
  parts: SignPart[];
  /** Everything here is a little alive: x, y and radius of its eyes. */
  eyes: [number, number, number?][];
};

const oval = (x: number, y: number, rx: number, ry = rx) =>
  `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const box = (x: number, y: number, w: number, h: number, r = 4) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
const smile = (x: number, y: number, w = 7) => ({ d: `M${x - w} ${y}q${w} ${w} ${2 * w} 0`, line: 3 });

export const signScenes: readonly SignSceneData[] = [
  {
    name: 'a teapot',
    parts: [
      { d: 'M62 78Q32 72 33 95Q35 116 66 112', line: 7 },
      { d: 'M136 92Q156 86 160 62L175 66Q172 104 134 112Z', fill: 'tan' },
      { d: oval(100, 98, 43, 34), fill: 'tan' },
      { d: 'M72 74Q100 48 128 74Q100 82 72 74Z', fill: 'peach' },
      { d: oval(100, 53, 6), fill: 'slate' },
      { d: 'M170 48q-6-8 0-14t0-14', line: 3 },
      smile(100, 112),
    ],
    eyes: [[86, 98], [114, 98]],
  },
  {
    name: 'an umbrella',
    parts: [
      { d: 'M100 80V132Q100 147 87 147Q75 147 75 135', line: 6 },
      { d: 'M100 34V20', line: 5 },
      { d: 'M34 86Q40 34 100 32Q160 34 166 86Q150 74 133 86Q117 74 100 86Q83 74 67 86Q50 74 34 86Z', fill: 'slate' },
      { d: 'M100 32Q76 54 67 86M100 32Q124 54 133 86', line: 3 },
      { d: 'M36 112l-5 12M150 108l-5 12M168 126l-5 12', line: 3 },
    ],
    eyes: [[89, 64], [111, 64]],
  },
  {
    name: 'a cactus',
    parts: [
      { d: 'M84 98H64Q48 98 48 82V68Q48 60 57 60Q66 60 66 68V80H84Z', fill: 'pine' },
      { d: 'M116 86H134V60Q134 52 143 52Q152 52 152 60V88Q152 104 136 104H116Z', fill: 'pine' },
      { d: box(80, 32, 40, 94, 20), fill: 'pine' },
      { d: 'M68 118H132L124 148H76Z', fill: 'peach' },
      { d: oval(100, 28, 9, 7), fill: 'peach' },
      { d: 'M92 92v7M108 98v7M100 82v7', line: 3 },
      smile(100, 74, 5),
    ],
    eyes: [[91, 60, 6], [109, 60, 6]],
  },
  {
    name: 'a snail',
    parts: [
      { d: 'M148 76L142 48M158 76L166 48', line: 4 },
      { d: 'M34 132Q34 118 54 118H124Q138 100 138 78Q142 66 154 66Q168 68 168 84Q168 118 146 132Z', fill: 'cream' },
      { d: oval(86, 82, 40, 38), fill: 'tan' },
      { d: 'M86 84Q94 82 92 74Q84 66 74 76Q66 92 80 102Q100 106 106 88Q108 60 82 58Q58 62 58 86', line: 4 },
      smile(156, 96, 5),
    ],
    eyes: [[142, 44], [166, 44]],
  },
  {
    name: 'a sailing boat',
    parts: [
      { d: 'M98 112V22', line: 5 },
      { d: 'M106 30Q152 64 154 102H106Z', fill: 'cream' },
      { d: 'M90 44V102H52Z', fill: 'pine' },
      { d: 'M98 22L118 15L98 10Z', fill: 'peach' },
      { d: 'M36 110H164L146 140H56Z', fill: 'peach' },
      { d: 'M18 146q10-9 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0', line: 4 },
    ],
    eyes: [[88, 124, 6], [110, 124, 6]],
  },
  {
    name: 'a kite',
    parts: [
      { d: 'M100 112Q132 122 106 134Q84 144 116 154', line: 3 },
      { d: 'M120 118l12-6v14ZM120 118l-12-6v14Z', fill: 'slate', line: 2.5 },
      { d: 'M98 140l12-6v14ZM98 140l-12-6v14Z', fill: 'slate', line: 2.5 },
      { d: 'M100 14L146 62L100 114Z', fill: 'peach' },
      { d: 'M100 14L54 62L100 114Z', fill: 'pine' },
      { d: 'M54 62H146', line: 3 },
      smile(100, 78),
    ],
    eyes: [[87, 48], [113, 48]],
  },
  {
    name: 'a mushroom',
    parts: [
      { d: 'M80 84L74 136Q100 150 126 136L120 84Z', fill: 'cream' },
      { d: 'M36 90Q42 30 100 28Q158 30 164 90Q100 106 36 90Z', fill: 'peach' },
      { d: oval(72, 62, 10, 8), fill: 'cream', line: 3 },
      { d: oval(112, 50, 12, 9), fill: 'cream', line: 3 },
      { d: oval(140, 78, 8, 6), fill: 'cream', line: 3 },
      smile(100, 128, 6),
    ],
    eyes: [[89, 114], [111, 114]],
  },
  {
    name: 'a fish',
    parts: [
      { d: 'M88 60Q100 32 128 42L122 66', fill: 'slate' },
      { d: 'M136 86L176 54Q164 86 176 118Z', fill: 'slate' },
      { d: 'M38 88Q66 44 116 56Q138 64 150 86Q138 110 116 118Q66 130 38 88Z', fill: 'pine' },
      { d: 'M90 66Q104 88 90 112M112 72q8 7 0 14M112 90q8 7 0 14', line: 3 },
      { d: 'M46 98q8 4 14-1', line: 3 },
      { d: oval(28, 58, 6), line: 3 },
      { d: oval(38, 38, 4), line: 3 },
    ],
    eyes: [[70, 80, 9]],
  },
  {
    name: 'a house',
    parts: [
      { d: box(124, 34, 16, 34, 2), fill: 'slate' },
      { d: 'M132 26q-7-6 0-12q8-6 0-12', line: 3 },
      { d: box(56, 74, 88, 70, 4), fill: 'cream' },
      { d: 'M40 82L100 28L160 82Z', fill: 'peach' },
      { d: 'M88 144V120Q100 106 112 120V144Z', fill: 'slate' },
    ],
    eyes: [[76, 102, 9], [124, 102, 9]],
  },
  {
    name: 'a moon',
    parts: [
      { d: 'M112 16A66 66 0 1 0 156 116A56 56 0 0 1 112 16Z', fill: 'tan' },
      { d: 'M152 34l5 11l12 1l-9 8l3 12l-11-6l-11 6l3-12l-9-8l12-1Z', fill: 'cream', line: 3 },
      { d: 'M134 82l3 6l7 1l-5 5l1 7l-6-3l-6 3l1-7l-5-5l7-1Z', fill: 'cream', line: 2.5 },
      { d: 'M56 74q9 9 18 0M62 104q10 8 20-2', line: 4 },
    ],
    eyes: [],
  },
  {
    name: 'a bicycle',
    parts: [
      { d: oval(54, 108, 31), fill: 'cream' },
      { d: oval(146, 108, 31), fill: 'cream' },
      { d: 'M54 108L82 66H128L98 108ZM76 52L98 108M128 66L146 108', line: 5 },
      { d: 'M124 48L128 66M124 48H142Q148 48 148 56', line: 5 },
      { d: 'M62 50Q78 42 92 50Q78 58 62 50Z', fill: 'slate' },
      { d: oval(98, 108, 7), fill: 'peach' },
    ],
    eyes: [[54, 108, 9], [146, 108, 9]],
  },
  {
    name: 'a cat',
    parts: [
      { d: 'M132 136Q172 138 162 98', line: 8 },
      { d: 'M70 104Q56 148 74 148H126Q144 148 130 104Z', fill: 'tan' },
      { d: 'M54 66L56 18L82 40Q100 36 118 40L144 18L146 66Q148 112 100 114Q52 112 54 66Z', fill: 'tan' },
      { d: 'M94 84H106L100 91Z', fill: 'ink', line: 2 },
      { d: 'M100 91q-5 8-12 4M100 91q5 8 12 4M44 78l22 4M44 94l22-3M156 78l-22 4M156 94l-22-3', line: 3 },
    ],
    eyes: [[80, 70, 9], [120, 70, 9]],
  },
  {
    name: 'a key',
    parts: [
      { d: 'M88 70H176V110H162V92H150V104H136V92H88Z', fill: 'tan' },
      { d: oval(62, 82, 38), fill: 'tan' },
      { d: 'M34 56Q14 34 34 20Q54 14 46 44', line: 4 },
      smile(62, 96),
    ],
    eyes: [[50, 78], [76, 78]],
  },
  {
    name: 'an ice cream',
    parts: [
      { d: 'M66 82L100 154L134 82Z', fill: 'tan' },
      { d: 'M80 88L108 138M98 88L116 120M120 88L92 138M102 88L84 120', line: 2.5 },
      { d: oval(80, 70, 25, 22), fill: 'peach' },
      { d: oval(120, 70, 25, 22), fill: 'cream' },
      { d: oval(100, 44, 26, 24), fill: 'pine' },
      { d: oval(100, 15, 7), fill: 'peach' },
      smile(100, 54, 5),
    ],
    eyes: [[90, 42], [110, 42]],
  },
  {
    name: 'a butterfly',
    parts: [
      { d: 'M94 82Q66 16 36 34Q10 62 92 92Z', fill: 'peach' },
      { d: 'M106 82Q134 16 164 34Q190 62 108 92Z', fill: 'peach' },
      { d: 'M94 92Q40 92 46 126Q64 152 98 104Z', fill: 'pine' },
      { d: 'M106 92Q160 92 154 126Q136 152 102 104Z', fill: 'pine' },
      { d: oval(54, 54, 8), fill: 'cream', line: 3 },
      { d: oval(146, 54, 8), fill: 'cream', line: 3 },
      { d: 'M94 44Q90 26 76 24M106 44Q110 26 124 24', line: 3.5 },
      { d: oval(100, 96, 8, 32), fill: 'slate' },
      { d: oval(100, 56, 16, 15), fill: 'cream' },
    ],
    eyes: [[94, 55, 5], [107, 55, 5]],
  },
  {
    name: 'a guitar',
    parts: [
      { d: 'M100 74Q132 68 130 90Q129 98 124 104Q144 116 136 136Q124 156 100 154Q76 156 64 136Q56 116 76 104Q71 98 70 90Q68 68 100 74Z', fill: 'tan' },
      { d: oval(100, 118, 12), fill: 'ink' },
      { d: box(94, 24, 12, 74, 2), fill: 'slate' },
      { d: box(88, 6, 24, 24, 5), fill: 'cream' },
      { d: 'M82 12h6M82 23h6M112 12h6M112 23h6M86 140H114', line: 4 },
      { d: 'M98 30V140M102 30V140', line: 1.5 },
    ],
    eyes: [[83, 90, 6], [117, 90, 6]],
  },
  {
    name: 'an alarm clock',
    parts: [
      { d: 'M66 124L52 146M134 124L148 146', line: 7 },
      { d: 'M46 54Q40 26 70 24L82 38Z', fill: 'peach' },
      { d: 'M154 54Q160 26 130 24L118 38Z', fill: 'peach' },
      { d: 'M100 38V24M90 22H110', line: 5 },
      { d: oval(100, 90, 52), fill: 'cream' },
      { d: 'M100 46v7M100 127v7M56 90h7M137 90h7', line: 4 },
      { d: 'M100 92V62M100 92L122 106', line: 5 },
    ],
    eyes: [[80, 82], [120, 82]],
  },
  {
    name: 'mountains',
    parts: [
      { d: oval(156, 36, 16), fill: 'peach' },
      { d: 'M92 142L140 62L190 142Z', fill: 'pine' },
      { d: 'M140 62L126 86L134 82L141 91L148 82L155 86Z', fill: 'cream', line: 3 },
      { d: 'M10 142L78 26L146 142Z', fill: 'slate' },
      { d: 'M78 26L56 63L67 58L78 71L90 58L100 63Z', fill: 'cream', line: 3 },
      { d: 'M4 143H196', line: 4 },
      smile(78, 116),
    ],
    eyes: [[65, 100], [91, 100]],
  },
  {
    name: 'a crown',
    parts: [
      { d: 'M46 120L36 52L68 80L100 34L132 80L164 52L154 120Z', fill: 'tan' },
      { d: box(42, 116, 116, 22, 6), fill: 'peach' },
      { d: oval(36, 48, 8), fill: 'cream' },
      { d: oval(100, 29, 9), fill: 'cream' },
      { d: oval(164, 48, 8), fill: 'cream' },
      { d: 'M70 121l6 6l-6 6l-6-6ZM100 121l6 6l-6 6l-6-6ZM130 121l6 6l-6 6l-6-6Z', fill: 'slate', line: 2 },
      smile(100, 104),
    ],
    eyes: [[84, 92], [116, 92]],
  },
  {
    name: 'a lighthouse',
    parts: [
      { d: 'M120 36L186 18V62Z', fill: 'cream', line: 3 },
      { d: 'M40 150Q56 126 100 134Q144 126 160 150Z', fill: 'pine' },
      { d: 'M78 54H122L132 142H68Z', fill: 'cream' },
      { d: 'M76 70H124L126 88H74Z', fill: 'peach', line: 3 },
      { d: 'M71 114H129L131 132H69Z', fill: 'peach', line: 3 },
      { d: box(86, 26, 28, 24, 2), fill: 'tan' },
      { d: 'M80 28L100 8L120 28Z', fill: 'slate' },
      { d: box(72, 48, 56, 9, 3), fill: 'slate' },
    ],
    eyes: [[90, 101, 6], [110, 101, 6]],
  },
];
