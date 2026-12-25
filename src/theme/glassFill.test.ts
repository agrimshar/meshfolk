import { describe, expect, it } from 'vitest';

import { contrast, over } from './contrast';
import { GLASS_FILL_ALPHA, glassFills, parseColor } from './glassFill';
import { colorTokens } from './tokens.extended';

/** The worst screens behind: the darkest ink under light glass, the lightest cream and plate under dark glass. */
const worstBehind = {
  light: [colorTokens.dark.onPrimary, colorTokens.light.onSurface, colorTokens.dark.surface],
  dark: [colorTokens.dark.plate, colorTokens.dark.onSurface, colorTokens.dark.primary],
};

describe('glassFills', () => {
  it('gives the four fills', () => {
    expect(glassFills('light')).toEqual({ regular: 'rgba(255, 253, 247, 0.86)', strong: 'rgba(255, 253, 247, 0.88)' });
    expect(glassFills('dark')).toEqual({ regular: 'rgba(50, 55, 38, 0.86)', strong: 'rgba(38, 42, 27, 0.86)' });
  });
  it.each(['light', 'dark'] as const)('%s: every fill is at least the floor', (scheme) => {
    for (const fill of Object.values(glassFills(scheme))) expect(parseColor(fill).a).toBeGreaterThanOrEqual(GLASS_FILL_ALPHA);
  });
  it.each(['light', 'dark'] as const)('%s: text on glass keeps 4.5:1 with no blur', (scheme) => {
    const c = colorTokens[scheme];
    for (const fill of Object.values(glassFills(scheme)))
      for (const behind of worstBehind[scheme])
        for (const text of [c.onSurface, c.onSurfaceVariant, c.positive, c.caution, c.danger, c.info])
          expect(contrast(parseColor(text), over(fill, parseColor(behind)))).toBeGreaterThanOrEqual(4.5);
  });
});
