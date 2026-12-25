import { describe, expect, it } from 'vitest';

import { contrast, contrastPairs, grounds, MIN_CONTRAST, over } from './contrast';
import { glassFills, parseColor } from './glassFill';
import { colorTokens, flatGlassTokens, toneColors } from './tokens.extended';

/**
 * Every allowed text and fill pair with its ratio, [light, dark]. Change a colour and this
 * table says what else it changed: check each new number, then write it here.
 */
const RATIOS: Record<string, Record<string, [light: number, dark: number]>> = {
  'text onSurface': {
    paper: [10.62, 14.54], paperTopLeft: [9.58, 11.86], paperBottomRight: [9.77, 12.85], band: [7.82, 9.43],
    surface: [11.22, 14.60], surfaceContainer: [12.64, 12.81], surfaceContainerHigh: [10.20, 10.71], pressedRow: [10.96, 9.60],
    glass: [12.44, 11.24], glassStrong: [12.47, 13.06], flatGlass: [11.89, 11.68], flatGlassStrong: [12.01, 13.49],
    fillOnGround: [8.49, 9.98], primaryContainer: [9.59, 9.43], secondaryContainer: [9.27, 7.28],
  },
  'text onSurfaceVariant': {
    paper: [6.33, 9.64], paperTopLeft: [5.71, 7.87], paperBottomRight: [5.82, 8.52], band: [4.66, 6.25], surface: [6.69, 9.68],
    surfaceContainer: [7.54, 8.50], surfaceContainerHigh: [6.08, 7.10], pressedRow: [6.53, 6.37], glass: [7.41, 7.45],
    glassStrong: [7.43, 8.66], flatGlass: [7.09, 7.74], flatGlassStrong: [7.16, 8.95], fillOnGround: [5.06, 6.62],
    primaryContainer: [5.72, 6.25], secondaryContainer: [5.53, 4.83],
  },
  'text positive': {
    paper: [5.70, 9.74], paperTopLeft: [5.15, 7.94], paperBottomRight: [5.25, 8.60], surface: [6.03, 9.78],
    surfaceContainer: [6.79, 8.58], surfaceContainerHigh: [5.48, 7.17], pressedRow: [5.89, 6.43], glass: [6.68, 7.53],
    glassStrong: [6.70, 8.75], flatGlass: [6.39, 7.82], flatGlassStrong: [6.45, 9.03], fillOnGround: [4.56, 6.68],
    positiveContainer: [5.00, 6.27],
  },
  'text caution': {
    paper: [5.70, 9.68], paperTopLeft: [5.14, 7.89], paperBottomRight: [5.24, 8.55], surface: [6.02, 9.71],
    surfaceContainer: [6.79, 8.52], surfaceContainerHigh: [5.48, 7.13], pressedRow: [5.88, 6.39], glass: [6.68, 7.48],
    glassStrong: [6.69, 8.69], flatGlass: [6.38, 7.77], flatGlassStrong: [6.44, 8.98], fillOnGround: [4.56, 6.64],
    cautionContainer: [5.11, 6.53],
  },
  'text danger': {
    paper: [6.10, 9.89], paperTopLeft: [5.50, 8.07], paperBottomRight: [5.61, 8.74], surface: [6.44, 9.93],
    surfaceContainer: [7.26, 8.72], surfaceContainerHigh: [5.86, 7.28], pressedRow: [6.29, 6.53], glass: [7.14, 7.64],
    glassStrong: [7.16, 8.89], flatGlass: [6.83, 7.94], flatGlassStrong: [6.89, 9.18], fillOnGround: [4.88, 6.79],
    dangerContainer: [5.24, 6.98],
  },
  'text info': {
    paper: [6.03, 9.67], paperTopLeft: [5.44, 7.89], paperBottomRight: [5.55, 8.54], surface: [6.37, 9.70],
    surfaceContainer: [7.18, 8.52], surfaceContainerHigh: [5.79, 7.12], pressedRow: [6.22, 6.38], glass: [7.06, 7.47],
    glassStrong: [7.08, 8.69], flatGlass: [6.75, 7.76], flatGlassStrong: [6.82, 8.97], fillOnGround: [4.82, 6.63],
    infoContainer: [5.28, 6.25],
  },
  'text onPrimary': { primary: [12.12, 11.10] },
  'text onAccent': { accent: [4.77, 6.28] },
  'text inverseOnSurface': { inverseSurface: [14.03, 14.60] },
  'text onPrimaryContainer': { primaryContainer: [9.59, 9.43] },
  'text onSecondaryContainer': { secondaryContainer: [9.27, 7.28] },
  'text onPlate': { plate: [12.64, 12.64] },
  'text onCamera': { cameraGround: [15.81, 15.81] },
  'text onPositive': { positive: [6.52, 9.24] },
  'text onPositiveContainer': { positiveContainer: [8.13, 8.23] },
  'text onCaution': { caution: [6.51, 8.79] },
  'text onCautionContainer': { cautionContainer: [7.87, 8.39] },
  'text onDanger': { danger: [6.96, 9.99] },
  'text onDangerContainer': { dangerContainer: [7.32, 9.18] },
  'text onInfo': { info: [6.88, 9.11] },
  'text onInfoContainer': { infoContainer: [8.10, 8.13] },
  'control accent': {
    paper: [4.18, 6.26], paperTopLeft: [3.77, 5.11], paperBottomRight: [3.84, 5.53], band: [3.08, 4.06], surface: [4.41, 6.28],
    surfaceContainer: [4.97, 5.51], surfaceContainerHigh: [4.01, 4.61], pressedRow: [4.31, 4.13], glass: [4.89, 4.84],
    glassStrong: [4.90, 5.62], flatGlass: [4.68, 5.03], flatGlassStrong: [4.72, 5.81], fillOnGround: [3.34, 4.30],
    primaryContainer: [3.77, 4.06], secondaryContainer: [3.65, 3.13],
  },
  'control controlOutline': {
    paper: [3.83, 5.41], paperTopLeft: [3.46, 4.41], paperBottomRight: [3.52, 4.78], surface: [4.04, 5.43],
    surfaceContainer: [4.56, 4.76], surfaceContainerHigh: [3.68, 3.98], pressedRow: [3.95, 3.57], glass: [4.48, 4.18],
    glassStrong: [4.49, 4.86], flatGlass: [4.29, 4.34], flatGlassStrong: [4.33, 5.01], fillOnGround: [3.06, 3.71],
    primaryContainer: [3.46, 3.50],
  },
  'control primary': {
    paper: [10.62, 12.43], paperTopLeft: [9.58, 10.14], paperBottomRight: [9.77, 10.98], surfaceContainer: [12.64, 10.95],
    surfaceContainerHigh: [10.20, 9.15], fillOnGround: [8.49, 8.53], glass: [12.44, 9.60], flatGlass: [11.89, 9.98],
    flatGlassStrong: [12.01, 11.53],
  },
  'control inverseSurface': {
    paper: [12.29, 14.54], paperTopLeft: [11.09, 11.86], paperBottomRight: [11.31, 12.85], surfaceContainer: [14.63, 12.81],
    surfaceContainerHigh: [11.81, 10.71], fillOnGround: [9.83, 9.98], glass: [14.40, 11.24], flatGlass: [13.77, 11.68],
    flatGlassStrong: [13.90, 13.49],
  },
};

const schemes = ['light', 'dark'] as const;

describe('contrastPairs', () => {
  it.each(schemes)('%s: every allowed pair has the ratio in the table', (scheme) => {
    const now: Record<string, Record<string, number>> = {};
    for (const p of contrastPairs(scheme)) (now[`${p.use} ${p.fg}`] ??= {})[p.on] = Math.round(p.ratio * 100) / 100;
    const table = Object.fromEntries(
      Object.entries(RATIOS).map(([fg, row]) => [fg, Object.fromEntries(Object.entries(row).map(([on, r]) => [on, r[schemes.indexOf(scheme)]]))]),
    );
    expect(now).toEqual(table);
  });
  it.each(schemes)('%s: text keeps 4.5:1, icons and controls 3:1', (scheme) => {
    expect(contrastPairs(scheme).filter((p) => p.ratio < MIN_CONTRAST[p.use])).toEqual([]);
  });
  it('the paper is darker than `surface`: the grain, as measured in the tile', () => {
    // The mean of all 160 x 160 pixels of grain@2x.png over `surface`: 237.7, 233.0, 221.7.
    const { r, g, b } = grounds('light').paper;
    expect([r, g, b].map(Math.round)).toEqual([238, 233, 222]);
  });
});

describe.each(schemes)('%s fills', (scheme) => {
  const g = grounds(scheme);
  const c = colorTokens[scheme];
  it('a tonal button, a track and a chip show on the paper', () => {
    expect(contrast(g.fillOnGround, g.paper)).toBeGreaterThanOrEqual(1.2);
    // The same step inside a card, where the older fill stays.
    expect(contrast(g.surfaceContainerHigh, g.surfaceContainer)).toBeGreaterThanOrEqual(1.19);
  });
  it('nothing inside a popup has the fill of flat glass', () => {
    const insets = [g.surfaceContainerHigh, g.fillOnGround, g.primaryContainer, g.secondaryContainer];
    const tones = Object.values(toneColors).map((t) => parseColor(c[t.container]));
    for (const fill of [...insets, ...tones]) expect(contrast(fill, g.flatGlassStrong)).toBeGreaterThanOrEqual(1.15);
    // `surfaceContainer` (an outlined chip or choice) carries a ring, so it only has to differ.
    for (const flat of Object.values(flatGlassTokens[scheme])) {
      expect([c.surfaceContainer, c.surfaceContainerHigh, c.fillOnGround, c.primaryContainer, c.secondaryContainer]).not.toContain(flat);
    }
  });
  it('a flat popup looks like one that blurs: strong glass over the scrim over the paper', () => {
    const blurred = over(glassFills(scheme).strong, over(c.scrim, g.paper));
    expect(contrast(blurred, g.flatGlassStrong)).toBeLessThan(1.12);
  });
  it('`error` is the old name of `danger`', () => {
    expect(c.error).toBe(c.danger);
  });
});
