import { describe, expect, it } from 'vitest';

import { CODE_BELOW, MEET_CODE_LEAST, MEET_CODE_MAX, MEET_GAP, meetLayout, peeker } from './meetLayout';

/** What the code, the monster over it, the timer and the least gaps take. */
const block = (code: number) => peeker(code).above + code + CODE_BELOW + 2 * MEET_GAP;
/** Scan, and under it 16px, the tab bar (64) and its 28px. */
const foot = 56;
const footBottom = 16 + 64 + 28;
const usual = { foot, footBottom, header: 40, minCode: 192, scanWidth: 120 };
/** A window's height under Meet's top padding: 24 on a short one. */
const under = (window: number) => window - (window < 700 ? 24 : 56);

describe('my code on Meet', () => {
  it('a phone (390 by 844): as wide as the words above it', () => {
    expect(meetLayout({ ...usual, width: 342, height: under(844) })).toEqual({ code: MEET_CODE_MAX, scan: 'foot' });
  });
  it('a small phone (320 by 568): smaller, and all of it in view above Scan', () => {
    const height = under(568);
    const { code, scan } = meetLayout({ ...usual, width: 272, height });
    expect(scan).toBe('foot');
    expect(code).toBeGreaterThan(210);
    expect(block(code) + 40).toBeLessThanOrEqual(height - foot - footBottom);
    expect(block(code + 2) + 40).toBeGreaterThan(height - foot - footBottom);
  });
  it('there on a first run, with Bump beside Scan and its line: the gaps give way, not the code', () => {
    expect(meetLayout({ ...usual, width: 272, height: under(568), header: 30 + 8 + 24, foot: 56 + 28 })).toEqual({ code: 192, scan: 'foot' });
  });
  it('never wider than the screen', () => {
    expect(meetLayout({ ...usual, width: 272, height: 1064 }).code).toBe(272);
  });
  it('the monster grows with the code, as the frame draws it', () => {
    expect(peeker(240)).toEqual({ height: 64, above: 38 });
    expect(peeker(340).above).toBeGreaterThan(50);
  });
});

describe('a window too short for the code over Scan', () => {
  // A phone on its side in a browser, and a laptop zoomed to 200%.
  const short: [number, number][] = [[844, 390], [667, 375], [740, 360], [932, 430], [915, 412], [683, 325], [640, 360]];
  it('the code comes first, whole over the tab bar, never smaller than its least size, with Scan beside it', () => {
    for (const [, window] of short) {
      const { code, scan } = meetLayout({ ...usual, width: 384, height: under(window) });
      expect([scan, code + MEET_GAP + usual.scanWidth <= 384]).toEqual(['beside', true]);
      expect(code).toBeGreaterThanOrEqual(192);
      expect(24 + code).toBeLessThanOrEqual(window - 64 - 28);
    }
  });
  it('with its timer in view as well on a phone', () => {
    expect(24 + meetLayout({ ...usual, width: 384, height: under(360) }).code + CODE_BELOW).toBeLessThanOrEqual(360 - 64 - 28);
  });
  it('at 400% (320 by 256) it gives way, so that it is still whole', () => {
    const { code, scan } = meetLayout({ ...usual, width: 272, height: under(256) });
    expect(scan).toBe('beside');
    expect(code).toBeGreaterThan(MEET_CODE_LEAST);
    expect(24 + code).toBeLessThanOrEqual(256 - 64 - 28);
  });
  it('large text: the words and Scan go under the code, which keeps the width', () => {
    expect(meetLayout({ ...usual, width: 342, height: under(844), header: 480, scanWidth: 240 })).toEqual({ code: MEET_CODE_MAX, scan: 'under' });
  });
});
