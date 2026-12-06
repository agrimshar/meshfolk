import { describe, expect, it } from 'vitest';

import { scanLayout } from './scanLayout';

const web = { top: 56, bottom: 40, titleHeight: 40, footHeight: 80 };

describe('scanLayout (F11)', () => {
  it('fits 320 by 568 with nothing overlapping', () => {
    expect(scanLayout({ width: 320, height: 568, ...web })).toEqual({ hole: { x: 32, y: 176, side: 256 }, titleTop: 120, footTop: 448 });
  });
  it('fits 375 by 667', () => {
    expect(scanLayout({ width: 375, height: 667, ...web })).toEqual({ hole: { x: 32, y: 176, side: 311 }, titleTop: 120, footTop: 503 });
  });
  it('sits slightly above the middle at 390 by 844', () => {
    expect(scanLayout({ width: 390, height: 844, ...web })).toEqual({ hole: { x: 32, y: 217, side: 326 }, titleTop: 161, footTop: 559 });
  });
  it('stops at 360 in the 430 web column', () => {
    expect(scanLayout({ width: 430, height: 900, ...web }).hole).toEqual({ x: 35, y: 225, side: 360 });
  });
  it('shrinks the hole when the title takes two lines on a small phone', () => {
    expect(scanLayout({ width: 320, height: 568, ...web, titleHeight: 80 })).toEqual({ hole: { x: 52, y: 216, side: 216 }, titleTop: 120, footTop: 448 });
  });
});
