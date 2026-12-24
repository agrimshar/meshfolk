import { describe, expect, it } from 'vitest';

import { reachPast, webReach } from './touchTarget';

describe('reachPast', () => {
  it('brings a 36px chip to 48px, above and below only when it is wide enough', () => {
    expect(reachPast(120, 36, 48)).toEqual({ top: 6, bottom: 6, left: 0, right: 0 });
  });
  it('reaches out on every side of a 40px round button', () => {
    expect(reachPast(40, 40, 48)).toEqual({ top: 4, bottom: 4, left: 4, right: 4 });
  });
  it('adds nothing to a control of the full size or larger', () => {
    expect(reachPast(48, 48, 48)).toBeUndefined();
    expect(reachPast(300, 72, 48)).toBeUndefined();
  });
});

describe('webReach', () => {
  it('is half the target, measured from the middle of the control', () => {
    expect(webReach(48)).toBe('min(0px, calc(50% - 24px))');
  });
});
