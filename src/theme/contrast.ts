// Which text and which fill may meet, and how much contrast each pair has. Pure.
//
// `contrastPairs(scheme)` is the list of allowed pairs: contrast.test.ts pins the ratio of
// every row in both schemes, and the Color section of the gallery draws them. To use a pair
// that is not here, add it here first; if the test fails, the pair is not allowed.
import { glassFills, parseColor, type Rgb } from './glassFill';
import { colorTokens, flatGlassTokens, paperTokens, stateTokens, type ColorToken } from './tokens.extended';

type Scheme = 'light' | 'dark';

/** Text needs 4.5:1. Icons, control outlines and solid control fills need 3:1. */
export const MIN_CONTRAST = { text: 4.5, control: 3 } as const;

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ({ r, g, b }: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** WCAG contrast of two opaque colours. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** `top` laid over an opaque colour, at its own alpha times `opacity`. */
export function over(top: string, behind: Rgb, opacity = 1): Rgb {
  const t = parseColor(top);
  const a = t.a * opacity;
  const mix = (k: keyof Rgb) => t[k] * a + behind[k] * (1 - a);
  return { r: mix('r'), g: mix('g'), b: mix('b') };
}

/** The average pixel of the grain tile (assets/paper/grain@2x.png): olive ink at 3.2%. It darkens cream from 244 to 238. */
const GRAIN = { color: 'rgb(47, 52, 32)', opacity: 0.032 };

/** Every surface words and controls sit on, as an opaque colour. */
export function grounds(scheme: Scheme) {
  const c = colorTokens[scheme];
  const paper = paperTokens[scheme];
  const surface = parseColor(c.surface);
  const grain = (under: Rgb) => over(GRAIN.color, under, GRAIN.opacity * paper.grainOpacity);
  const glass = glassFills(scheme);
  const card = parseColor(c.surfaceContainer);
  return {
    /** `surface` as it shows: with the grain, and at the full strength of each corner tint. */
    paper: grain(surface),
    paperTopLeft: grain(over(paper.tintTopLeft.color, surface, paper.tintTopLeft.opacity)),
    paperBottomRight: grain(over(paper.tintBottomRight.color, surface, paper.tintBottomRight.opacity)),
    band: parseColor(paper.band),
    surface,
    surfaceContainer: card,
    surfaceContainerHigh: parseColor(c.surfaceContainerHigh),
    fillOnGround: parseColor(c.fillOnGround),
    primaryContainer: parseColor(c.primaryContainer),
    secondaryContainer: parseColor(c.secondaryContainer),
    /** A pressed row on a card. */
    pressedRow: over(stateTokens[scheme].pressedLayer, card),
    /** Glass over the paper. Over the worst screen behind: glassFill.test.ts. */
    glass: over(glass.regular, surface),
    glassStrong: over(glass.strong, surface),
    flatGlass: parseColor(flatGlassTokens[scheme].regular),
    flatGlassStrong: parseColor(flatGlassTokens[scheme].strong),
  };
}

export type Ground = keyof ReturnType<typeof grounds>;
type Use = keyof typeof MIN_CONTRAST;
export type ContrastPair = { fg: ColorToken; on: Ground | ColorToken; use: Use; ratio: number };

const papers = ['paper', 'paperTopLeft', 'paperBottomRight'] as const satisfies Ground[];
const cards = ['surface', 'surfaceContainer', 'surfaceContainerHigh', 'pressedRow', 'glass', 'glassStrong', 'flatGlass', 'flatGlassStrong'] as const satisfies Ground[];
const fills = ['fillOnGround', 'primaryContainer', 'secondaryContainer'] as const satisfies Ground[];

const rules: { use: Use; fg: ColorToken[]; on: readonly (Ground | ColorToken)[] }[] = [
  { use: 'text', fg: ['onSurface', 'onSurfaceVariant'], on: [...papers, 'band', ...cards, ...fills] },
  // The tones as words: on paper, cards and glass, and on the tonal fill of a button.
  { use: 'text', fg: ['positive', 'caution', 'danger', 'info'], on: [...papers, ...cards, 'fillOnGround'] },
  { use: 'text', fg: ['onPrimary'], on: ['primary'] },
  { use: 'text', fg: ['onAccent'], on: ['accent'] },
  { use: 'text', fg: ['inverseOnSurface'], on: ['inverseSurface'] },
  { use: 'text', fg: ['onPrimaryContainer'], on: ['primaryContainer'] },
  { use: 'text', fg: ['onSecondaryContainer'], on: ['secondaryContainer'] },
  { use: 'text', fg: ['onPlate'], on: ['plate'] },
  { use: 'text', fg: ['onCamera'], on: ['cameraGround'] },
  { use: 'text', fg: ['onPositive'], on: ['positive'] },
  { use: 'text', fg: ['onPositiveContainer', 'positive'], on: ['positiveContainer'] },
  { use: 'text', fg: ['onCaution'], on: ['caution'] },
  { use: 'text', fg: ['onCautionContainer', 'caution'], on: ['cautionContainer'] },
  { use: 'text', fg: ['onDanger'], on: ['danger'] },
  { use: 'text', fg: ['onDangerContainer', 'danger'], on: ['dangerContainer'] },
  { use: 'text', fg: ['onInfo'], on: ['info'] },
  { use: 'text', fg: ['onInfoContainer', 'info'], on: ['infoContainer'] },
  // Icons, dots, the focus ring, the send button; the outline of a control.
  { use: 'control', fg: ['accent'], on: [...papers, 'band', ...cards, ...fills] },
  { use: 'control', fg: ['controlOutline'], on: [...papers, ...cards, 'fillOnGround', 'primaryContainer'] },
  { use: 'control', fg: ['primary', 'inverseSurface'], on: [...papers, 'surfaceContainer', 'surfaceContainerHigh', 'fillOnGround', 'glass', 'flatGlass', 'flatGlassStrong'] },
];

/** Every allowed pair in a scheme, with its ratio. */
export function contrastPairs(scheme: Scheme): ContrastPair[] {
  const surfaces: Partial<Record<string, Rgb>> = grounds(scheme);
  const c = colorTokens[scheme];
  return rules.flatMap(({ use, fg, on }) =>
    on.flatMap((ground) => {
      const behind = surfaces[ground] ?? parseColor(c[ground as ColorToken]);
      return fg.map((token) => ({ fg: token, on: ground, use, ratio: contrast(over(c[token], behind), behind) }));
    }),
  );
}
