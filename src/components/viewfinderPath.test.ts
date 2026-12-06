import { describe, expect, it } from 'vitest';

import { overlayPath } from './viewfinderPath';

describe('overlayPath', () => {
  it('draws the box and a rounded hole', () => {
    expect(overlayPath(100, 200, { x: 10, y: 20, side: 80 }, 24)).toBe(
      'M0 0H100V200H0Z M34 20H66A24 24 0 0 1 90 44V76A24 24 0 0 1 66 100H34A24 24 0 0 1 10 76V44A24 24 0 0 1 34 20Z',
    );
  });
  it('never uses a radius larger than half the hole', () => {
    expect(overlayPath(10, 10, { x: 0, y: 0, side: 10 }, 24)).toContain('A5 5');
  });
});
