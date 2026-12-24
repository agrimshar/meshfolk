import { describe, expect, it } from 'vitest';

import { CODE_BELOW, MEET_CODE_MAX, MEET_GAP, meetLayout, peeker } from './meetLayout';

/** What the code, the monster over it, the timer and the least gaps take. */
const block = (code: number) => peeker(code).above + code + CODE_BELOW + 2 * MEET_GAP;
/** Scan (56) and what is under it: 16px, the tab bar (64) and its 28px. */
const FOOT = 56 + 16 + 64 + 28;

describe('my code on Meet', () => {
  it('a phone (390 by 844): as wide as the words above it', () => {
    expect(meetLayout({ width: 342, room: 844 - 56 - FOOT, header: 40, minCode: 192 })).toEqual({ code: MEET_CODE_MAX, scrolls: false });
  });
  it('a small phone (320 by 568): smaller, and all of it in view above Scan', () => {
    const room = 568 - 24 - FOOT;
    const { code, scrolls } = meetLayout({ width: 272, room, header: 40, minCode: 192 });
    expect(scrolls).toBe(false);
    expect(code).toBeGreaterThan(210);
    expect(block(code) + 40).toBeLessThanOrEqual(room);
    expect(block(code + 2) + 40).toBeGreaterThan(room);
  });
  it('never wider than the screen', () => {
    expect(meetLayout({ width: 272, room: 900, header: 40, minCode: 192 }).code).toBe(272);
  });
  it('large text: the code keeps its least size and the part above Scan scrolls', () => {
    expect(meetLayout({ width: 272, room: 300, header: 150, minCode: 192 })).toEqual({ code: 192, scrolls: true });
  });
  it('the monster grows with the code, as the frame draws it', () => {
    expect(peeker(240)).toEqual({ height: 64, above: 38 });
    expect(peeker(340).above).toBeGreaterThan(50);
  });
});
