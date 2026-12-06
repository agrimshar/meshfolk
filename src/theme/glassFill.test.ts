import { describe, expect, it } from 'vitest';

import { GLASS_FILL_ALPHA, glassFills, parseColor } from './glassFill';
import { colorTokens } from './tokens.generated';

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: string, b: { r: number; g: number; b: number }) => {
  const [x, y] = [luminance(parseColor(a)), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** The fill composited over an opaque colour, as a screen shows it with no blur. */
const over = (fill: string, behind: string) => {
  const f = parseColor(fill);
  const b = parseColor(behind);
  const mix = (k: 'r' | 'g' | 'b') => f[k] * f.a + b[k] * (1 - f.a);
  return { r: mix('r'), g: mix('g'), b: mix('b') };
};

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
        for (const text of [c.onSurface, c.onSurfaceVariant, c.error])
          expect(contrast(text, over(fill, behind))).toBeGreaterThanOrEqual(4.5);
  });
});
