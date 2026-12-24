// Glass fills where glass blurs (iOS, web with backdrop-filter). Handoff F2. Where nothing
// blurs the fill is flatGlassTokens (tokens.extended.ts).
//
// tokens.json's glass (light 0.66, dark 0.08) and glass-strong (dark 0.82) assume the
// blur always draws. Where it does not (a browser that reports support but draws none,
// Safari 17 without the -webkit- spelling), the screen behind showed through and its text
// ran into the card's. Every fill is now at least GLASS_FILL_ALPHA opaque: the smallest
// step at which on-surface-variant keeps 4.5:1 over the worst screen behind with no blur
// at all (glassFill.test.ts). The hue comes from the tokens:
// - light: glass and glass-strong keep their colour.
// - dark regular: surface-container-high. Dark `glass` is a cream veil that turns solid
//   cream at this opacity.
// - dark strong: glass-strong's colour.
import { colorTokens } from './tokens.extended';

export const GLASS_FILL_ALPHA = 0.86;

export type Rgb = { r: number; g: number; b: number };
type Rgba = Rgb & { a: number };

/** Reads '#rrggbb' or 'rgb(a)(r, g, b[, a])'. */
export function parseColor(color: string): Rgba {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex) return { r: parseInt(hex[1], 16), g: parseInt(hex[2], 16), b: parseInt(hex[3], 16), a: 1 };
  const fn = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/.exec(color);
  if (fn) return { r: Number(fn[1]), g: Number(fn[2]), b: Number(fn[3]), a: fn[4] === undefined ? 1 : Number(fn[4]) };
  throw new Error(`glassFill: cannot read colour ${color}`);
}

const rgba = ({ r, g, b }: Rgba, a: number) => `rgba(${r}, ${g}, ${b}, ${a})`;

export function glassFills(scheme: 'light' | 'dark'): { regular: string; strong: string } {
  const c = colorTokens[scheme];
  const regular = parseColor(scheme === 'dark' ? c.surfaceContainerHigh : c.glass);
  const strong = parseColor(c.glassStrong);
  return {
    regular: rgba(regular, GLASS_FILL_ALPHA),
    strong: rgba(strong, Math.max(GLASS_FILL_ALPHA, strong.a)),
  };
}
