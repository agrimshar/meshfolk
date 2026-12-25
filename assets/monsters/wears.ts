// Something to wear: nine small things drawn over the eight monsters (profiles.wears, 1 to 9; 0 is
// nothing). Drawn for this app, not generated: `npm run design:sync` leaves this file alone.
//
// The box is the monsters' own, 108 by 108 with the disc at (54, 54) and a radius of 48. All eight
// heads end near y 36, the eyes begin near y 57 and the mouths end near y 91, so one drawing fits
// them all. `on` moves a thing on one monster, or gives the drawing for that monster instead: Mae's
// head is lower, and Lena has an antenna.
//
// The hand is theirs too: 2.6 lines in the same ink. A monster is never recoloured, by night either,
// so what it wears uses the colours of the theme that are the same by day and by night.
// tests/e2e/looks.mjs makes the sheet with every pair: look at it after any change here.

/** Colours of the theme (ColorToken) that do not change at night. onPlate is the monsters' ink. */
export type WearInk = 'onPlate' | 'plate' | 'tintPeach' | 'tintTan' | 'tintPine' | 'tintSlate';

export type WearMark = {
  d: string;
  /** Filled with this. Without it, a line alone. */
  fill?: WearInk;
  /** The width of the line round it, in the box. Without it, no line. */
  line?: number;
  /** @default 'onPlate' */
  ink?: WearInk;
  /** Left out below 32px, where it would be under half a pixel wide. */
  fine?: true;
};

export type Wear = {
  key: string;
  marks: readonly WearMark[];
  /** By monster: moved, or drawn for it. */
  on?: Readonly<Record<number, { move?: readonly [x: number, y: number]; marks?: readonly WearMark[] }>>;
};

/** A head without a face: what the picker puts each thing on. */
export const bareHead =
  'M20.1 109Q17.1 104.8 18.3 102.7 19.5 100.6 18.1 98.5 16.8 96.4 18.2 94.3 19.6 92.2 18.1 90 16.7 87.9 18 85.8 19.3 83.7 18 81.6 16.8 79.5 18.3 77.5 19.8 75.4 18.8 73.2 17.8 71 19.4 69.3 21.1 67.5 20.4 65.2 19.7 62.8 21.7 61.5 23.7 60.2 23.4 57.7 23.1 55.2 25.2 54.3 27.4 53.4 27.3 50.8 27.2 48.1 29.5 47.8 31.8 47.4 32.4 45 33 42.6 35.2 42.7 37.5 42.8 38.6 40.9 39.7 38.9 41.8 39.5 43.9 40 45.3 38 46.6 36.1 48.6 37.1 50.6 38.1 52.3 36.6 54 35.1 55.7 36.5 57.4 38 59.4 37.2 61.3 36.4 62.7 38.1 64.1 39.8 66.3 39.2 68.5 38.6 69.4 40.8 70.4 43 72.6 43 74.8 43 75.4 45.3 76 47.6 78.2 48.1 80.4 48.6 80.7 50.8 81 53.1 83.2 54 85.4 54.9 84.9 57.5 84.5 60.1 86.4 61.4 88.3 62.8 87.8 65.1 87.2 67.5 88.8 69.2 90.5 71 89.4 73.2 88.3 75.4 89.8 77.5 91.2 79.5 89.8 81.6 88.4 83.7 89.9 85.8 91.3 87.9 90.1 90 88.8 92.2 90.1 94.3 91.4 96.4 89.9 98.5 88.3 100.6 89.7 102.7 91 104.8 89.7 106.9L88.3 109Z';

const [MAE, LENA] = [4, 7];

/** The monsters' line, and a finer one for folds, ribs and veins. */
const LINE = 2.6;
const FINE = 1.8;

const pads: WearMark[] = [
  { d: 'M15.4 57.4C20 56 24.2 58 24.6 62.6C25 67.6 25 72.6 24.4 77C23.8 81 19.4 82.4 15.6 80.8C11.8 79 10.8 74.6 10.8 69.6C10.8 64.4 11.4 58.8 15.4 57.4Z', fill: 'tintPeach', line: LINE },
  { d: 'M92.8 57.2C88.2 55.8 84 57.8 83.6 62.4C83.2 67.4 83.2 72.4 83.8 76.8C84.4 80.8 88.8 82.2 92.6 80.6C96.4 78.8 97.4 74.4 97.4 69.4C97.4 64.2 96.8 58.6 92.8 57.2Z', fill: 'tintPeach', line: LINE },
];
/** Two lines on one path: the ink, and the band's own colour inside it. */
const band = (d: string): WearMark[] => [
  { d, line: 8 },
  { d, line: 3, ink: 'plate' },
];

export const wears: readonly Wear[] = [
  { key: 'nothing', marks: [] },
  {
    key: 'sprout',
    marks: [
      { d: 'M53.6 38.5C54.8 34 54.6 30.2 53 26.4', line: LINE },
      { d: 'M53 26.6C45.6 28.8 34.6 26.4 30.4 14.6C41.4 9.6 52.4 15.2 53 26.6Z', fill: 'tintPine', line: LINE },
      { d: 'M53 26.6C51.8 15.4 61.8 7.4 77.4 11C76.4 22.6 65.6 28.8 53 26.6Z', fill: 'tintPine', line: LINE },
      { d: 'M37 18.2C41.6 19.2 45.8 21.2 49 24.2M57.4 23.4C61.2 19.6 65.6 16.8 70.6 15.2', line: FINE, fine: true },
    ],
    on: {
      [MAE]: { move: [0, 2] },
      // Out of the antenna.
      [LENA]: {
        marks: [
          { d: 'M57.6 23.4C51.4 25 42.2 22.6 38.8 12.6C48 8.6 57.2 13.4 57.6 23.4Z', fill: 'tintPine', line: LINE },
          { d: 'M57.6 23.4C56.8 13.8 65 7.2 78 10.4C77 20 68 25 57.6 23.4Z', fill: 'tintPine', line: LINE },
          { d: 'M44.6 15.8C48.4 16.6 51.8 18.4 54.4 20.8M61.4 20.6C64.6 17.4 68.2 15 72.2 13.8', line: FINE, fine: true },
        ],
      },
    },
  },
  {
    key: 'beanie',
    marks: [
      { d: 'M26.4 41C25.6 22.6 38 14.4 54.4 14.2C70.8 14.4 82.8 23 81.8 40.6Z', fill: 'tintPeach', line: LINE },
      { d: 'M43 16.4C40.4 22.4 39.4 28.4 39.6 35M54.4 14.6C54 21 54 27.6 54.2 34M65.8 16.6C68.2 22.6 69 28.6 68.6 35', line: FINE, fine: true },
      { d: 'M23.8 39.2C42 32.6 67 32.4 84.4 38.8C87 41 87 46.6 84.6 49.6C67 43.4 42 43.6 24 50C21.4 47 21.2 41.8 23.8 39.2Z', fill: 'plate', line: LINE },
      { d: 'M33.4 37.4L34.2 45.4M43.8 35.6L44.2 43.6M54.2 35.2L54.2 43M64.6 35.6L64.2 43.4M75 37.2L74.2 45', line: FINE, fine: true },
      { d: 'M54.4 14.6C50.4 14.8 47.8 12.6 48 9.6C48.2 6.6 51 5 54.2 5C57.6 5 60.4 6.8 60.4 9.8C60.4 12.8 58 14.6 54.4 14.6Z', fill: 'plate', line: LINE },
    ],
  },
  {
    key: 'scarf',
    marks: [
      { d: 'M16.4 76.8C20.8 84 28 89.4 37 91.8L38 104.8C26 101.4 16 95 9.8 86.4C7.8 81.6 11.4 76.4 16.4 76.8Z', fill: 'tintSlate', line: LINE },
      { d: 'M20.8 84.2L13.8 90.8', line: 4, ink: 'plate' },
      { d: 'M33.6 93.2L28.4 91.4M32.4 97L26.8 95M31.6 101L26.6 99', line: 2.4, fine: true },
      // The end that is thrown across.
      { d: 'M91.8 76.6C84 89 70 94.4 54 94.4C48 94.4 42 93.6 36.4 91.8C33.8 95.4 32.2 99.6 31.8 103.8C38.8 106 46.4 107 54 107C73 107 89.4 99.4 98.4 86.2C100.2 81.4 96.6 76.2 91.8 76.6Z', fill: 'tintSlate', line: LINE },
      { d: 'M87.4 84.2L94.4 90.8M76 90.8L81 99.6M62.6 94.2L64.6 104.6M48.6 94.2L47 104.8', line: 4, ink: 'plate' },
      { d: 'M16.4 76.8C20.8 84 28 89.4 37 91.8C42 93.6 48 94.4 54 94.4C70 94.4 84 89 91.8 76.6', line: LINE },
    ],
  },
  {
    key: 'flower',
    marks: [
      { d: 'M85.5 34.3A6.3 6.3 0 1 1 86.9 40A5.9 5.9 0 1 1 82.2 44.4A6.4 6.4 0 1 1 76.8 42.8A6 6 0 1 1 75.2 36.6A6.2 6.2 0 1 1 79.2 32.6A5.8 5.8 0 1 1 85.5 34.3Z', fill: 'plate', line: 2.4 },
      { d: 'M81 34C83.8 34 85.4 35.8 85.2 38.4C85 41 83.4 42.6 80.8 42.4C78.2 42.2 76.8 40.6 76.8 38.2C76.8 35.6 78.4 34 81 34Z', fill: 'tintPeach', line: 2.4 },
    ],
    on: { [LENA]: { move: [2, 4] } },
  },
  {
    key: 'paper hat',
    marks: [
      { d: 'M55 6.8C62.4 15.8 71.4 25.4 81 34.8L28.4 35.2C37.8 25.6 47 16 55 6.8Z', fill: 'plate', line: LINE },
      { d: 'M55 7.4C54.4 16 54.2 24 54.4 31.6', line: FINE, fine: true },
      { d: 'M25.4 33.8C44 31.2 65 31 83.4 33.4C86.4 37.6 88.8 42 90.6 46.8C68 41.6 41 41.8 18.4 47.4C20.2 42.6 22.4 38 25.4 33.8Z', fill: 'plate', line: LINE },
      { d: 'M36 38.4C40.6 37.8 45 37.4 49.4 37.2M58.6 37.2C63.6 37.4 68.4 37.8 73 38.4', line: FINE, fine: true },
    ],
  },
  {
    key: 'bow',
    marks: [
      { d: 'M37 28.6C31.4 22.4 23.6 19.8 19.8 23.2C16.8 26.6 19.2 38.6 24.4 41C29.2 42.6 34.4 37 37 28.6Z', fill: 'tintPeach', line: LINE },
      { d: 'M37 28.6C41.6 21.6 48.4 16 53.4 17.6C57.8 19.4 58 31.4 54 35.4C49.8 38.6 42.4 34.4 37 28.6Z', fill: 'tintPeach', line: LINE },
      { d: 'M23.6 28C27.4 27.6 30.6 28 33.6 29M50 23.6C46.4 24.6 43.6 26.4 41 28.6', line: FINE, fine: true },
      { d: 'M34.8 24.4C37.4 22.6 40.8 23.6 41.6 26.4C42.4 29.6 41.4 32.6 38.6 33.4C35.8 34 33.6 32.2 33 29.4C32.6 27.2 33.2 25.4 34.8 24.4Z', fill: 'tintPeach', line: LINE },
    ],
    on: { [LENA]: { move: [-7, 9] } },
  },
  {
    key: 'pencil',
    marks: [
      { d: 'M72.4 38.4L88 24.6L94 31.4L78.4 45.2Z', fill: 'tintPeach', line: LINE },
      { d: 'M72.4 38.4L66.4 48.8L78.4 45.2Z', fill: 'plate', line: LINE },
      { d: 'M68.4 45.8L66.4 48.8L70.2 47.6Z', fill: 'onPlate', line: 1.6 },
      { d: 'M88 24.6C89.8 22.6 92.8 22.6 94.8 24.8C96.8 27 96.2 29.8 94 31.4Z', fill: 'plate', line: LINE },
      { d: 'M75.6 41.6L91 28', line: FINE, fine: true },
    ],
  },
  {
    key: 'acorn cap',
    marks: [
      { d: 'M53.4 17C52 13.4 52.8 9.8 56.4 6.8', line: 4.4 },
      { d: 'M20.4 40.6C19.4 26 35.4 16.6 54.2 16.4C73 16.6 88.8 26 87.8 40.4C87.4 43 84.6 44.6 81.6 45.4C64 49.4 44 49.6 26.6 45.8C23.4 45 20.8 43.2 20.4 40.6Z', fill: 'tintTan', line: LINE },
      { d: 'M29.6 45.8C33.4 34.6 45.4 24 61.6 17.4M44.2 47.8C49 36.8 60 27.4 75.2 21.6M60.4 47.8C64.4 39.6 72.4 32.4 83.6 28.2M78.6 45.6C74.6 34.4 62.8 24 46.6 17.4M64 47.8C59.2 36.6 48.4 27.4 33.2 21.6M47.8 47.8C43.8 39.4 35.8 32.4 24.8 28.2', line: FINE, fine: true },
    ],
    on: { [MAE]: { move: [0, -2] } },
  },
  {
    key: 'headphones',
    marks: [...band('M17.4 60C14.6 41 32 27.8 54 27.6C76 27.8 93.6 41 90.8 60'), ...pads],
    on: {
      [MAE]: { marks: [...band('M17.4 60C14.6 43 32 31.2 54 31C76 31.2 93.6 43 90.8 60'), ...pads] },
      // Under the ball of the antenna.
      [LENA]: { marks: [...band('M17.4 60C20.6 45.4 36 35.8 54 35.6C72 35.8 87.8 45.8 90.8 60'), ...pads] },
    },
  },
];
