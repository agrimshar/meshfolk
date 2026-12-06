import { describe, expect, it } from 'vitest';

import { CODE_ABOVE, CODE_BELOW, meetLayout } from './meetLayout';

// The web (no status bar, no home indicator): Scan may end 108px above the window's bottom
// (the tab bar's 28 + 64, then 16). The floors: top 24, gaps 24, code 192.
const floors = { scan: 56, minTop: 24, minGap: 24, minCode: 192 };
const web = (height: number, header = 40) => meetLayout({ scanEnd: height - 108, header, ...floors });
const frame = { top: 64, gap: 40, code: 240, overflow: 0 };
/** Where Scan ends with this layout (frame values from the screen's top). */
const scanEnd = (l: ReturnType<typeof meetLayout>, header = 40) =>
  l.top + header + 2 * l.gap + CODE_ABOVE + l.code + CODE_BELOW + floors.scan;

describe('meetLayout: Meet keeps the frame where it fits', () => {
  it('390 by 844 and 375 by 667: the frame exactly (Scan ends at 554)', () => {
    expect(web(844)).toEqual(frame);
    expect(web(667)).toEqual(frame);
    expect(scanEnd(web(667))).toBe(554);
  });
  it('mobile Safari on a 390 by 844 phone (about 664 tall): the frame', () => {
    expect(web(664)).toEqual(frame);
  });
  it('662 is the shortest window with the frame', () => {
    expect(web(662)).toEqual(frame);
    expect(web(661)).not.toEqual(frame);
  });
});

describe('meetLayout: a short window takes the top, then the gaps, then the code', () => {
  it('320 by 568: top 24, gaps 24, code 218; Scan ends 16px above the tab bar', () => {
    const l = web(568);
    expect(l).toEqual({ top: 24, gap: 24, code: 218, overflow: 0 });
    expect(scanEnd(l)).toBe(568 - 108);
  });
  it('mobile Safari on a 375 by 667 phone (about 553 tall): code 203', () => {
    expect(web(553)).toEqual({ top: 24, gap: 24, code: 203, overflow: 0 });
  });
  it('the top goes first', () => {
    expect(web(640)).toEqual({ top: 42, gap: 40, code: 240, overflow: 0 });
  });
  it('then the gaps, both alike', () => {
    expect(web(600)).toEqual({ top: 24, gap: 29, code: 240, overflow: 0 });
  });
  it('542 is the shortest window where Scan fits: the code at its floor, 192', () => {
    expect(web(542)).toEqual({ top: 24, gap: 24, code: 192, overflow: 0 });
    expect(web(541).overflow).toBe(1);
  });
  it('shorter still: everything at its floor and the rest scrolls', () => {
    expect(web(500)).toEqual({ top: 24, gap: 24, code: 192, overflow: 42 });
  });
});

describe('meetLayout: the first run (a two-line title and a line under it)', () => {
  it('375 by 667: Scan fits with the full code (top 24, gaps 26)', () => {
    const l = web(667, 112);
    expect(l).toEqual({ top: 24, gap: 26, code: 240, overflow: 0 });
    expect(scanEnd(l, 112)).toBeLessThanOrEqual(667 - 108);
  });
  it('390 by 664 (one-line title): only the top gives', () => {
    expect(web(664, 72)).toEqual({ top: 34, gap: 40, code: 240, overflow: 0 });
  });
  it('320 by 568: does not fit; floors, and 46px scroll', () => {
    expect(web(568, 112)).toEqual({ top: 24, gap: 24, code: 192, overflow: 46 });
  });
});

describe('meetLayout: phones', () => {
  it('an Android phone, 360 by 640, 24px status bar, 48px navigation bar: top 40 (16 under the bar), gaps 34', () => {
    // scanEnd: 640 - frame.bottom(28) (28 + 48 - 34) - 64 - 16; minTop: 24 + 16.
    expect(meetLayout({ scanEnd: 640 - 42 - 64 - 16, header: 40, ...floors, minTop: 40 })).toEqual({ top: 40, gap: 34, code: 240, overflow: 0 });
  });
  it('a notched iPhone keeps 16px under its status bar: the top cannot give', () => {
    // 62px status bar: frame values leave out its 15px over 47; minTop 62 + 16 - 15 = 63.
    const l = meetLayout({ scanEnd: 540, header: 40, ...floors, minTop: 63 });
    expect(l).toEqual({ top: 63, gap: 33, code: 240, overflow: 0 });
  });
});

describe('meetLayout: rules at every height', () => {
  for (const header of [40, 72, 112]) {
    it(`header ${header}: floors kept, Scan inside when nothing overflows, a taller window never has less`, () => {
      let last = { top: 0, gap: 0, code: 0, overflow: Infinity };
      for (let h = 400; h <= 1000; h += 1) {
        const l = web(h, header);
        expect(l.top).toBeGreaterThanOrEqual(24);
        expect(l.gap).toBeGreaterThanOrEqual(24);
        expect(l.code).toBeGreaterThanOrEqual(192);
        expect(l.top <= 64 && l.gap <= 40 && l.code <= 240).toBe(true);
        expect(scanEnd(l, header) - l.overflow).toBeLessThanOrEqual(h - 108);
        expect(l.top >= last.top && l.gap >= last.gap && l.code >= last.code && l.overflow <= last.overflow).toBe(true);
        last = l;
      }
    });
  }
});
