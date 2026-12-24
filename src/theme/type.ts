// Text styles, from typeTokens and fontScaleTokens (tokens.extended.ts). Use
// <Text variant="..."> from @/components. Never write a font size in a component.
import { Platform, type TextStyle } from 'react-native';

import { sansFamilies } from './fontNames';
import { serifFamily } from './fonts';
import { fontScaleTokens, typeTokens, type TextVariant, type TypeSpec } from './tokens.extended';

export type { TextVariant };

/**
 * Web only: meshfolk.css sets `-webkit-font-smoothing: antialiased` on body. Without it, macOS
 * browsers draw every glyph heavier (measured: 16% more ink for body text than the frames).
 */
const webSmoothing = Platform.OS === 'web' ? ({ WebkitFontSmoothing: 'antialiased' } as TextStyle) : null;

/**
 * Web only: the browser's own fonts, for a letter that ours do not have and until our files are there
 * (useAppFonts.web.ts). Without them a browser takes its page font, a Times. "System" is the name that
 * react-native-web turns into the system's list.
 */
const standIn = Platform.OS === 'web' ? { serif: ', Georgia, serif', sans: ', System' } : { serif: '', sans: '' };

function fontFamilyFor(spec: TypeSpec): string {
  if (spec.family === 'serif') return serifFamily(spec.fontSize) + standIn.serif;
  const family = (sansFamilies as Record<number, string>)[spec.weight];
  if (!family) throw new Error(`No sans font file for weight ${spec.weight}`);
  return family + standIn.sans;
}

function style(spec: TypeSpec, scale: number): TextStyle {
  return {
    fontFamily: fontFamilyFor(spec),
    fontSize: spec.fontSize * scale,
    lineHeight: spec.lineHeight * scale,
    letterSpacing: spec.letterSpacing * scale,
    ...webSmoothing,
  };
}

/**
 * Every style, grown by `scale` up to its role's cap. iOS and Android grow text themselves
 * (`maxFontSizeMultiplier`), so there `scale` is always 1; the web passes the browser's
 * font size (fontScale.ts).
 */
export function textStyles(scale: number): Record<TextVariant, TextStyle> {
  return Object.fromEntries(
    (Object.keys(typeTokens) as TextVariant[]).map((v) => [v, style(typeTokens[v], Math.min(scale, fontScaleTokens[v]))]),
  ) as Record<TextVariant, TextStyle>;
}

export const textVariants = textStyles(1);

/** How far text people read may grow: Dynamic Type, Android font size, the browser's font size. Other roles: `theme.fontScaleCaps`. */
export const MAX_FONT_SCALE = fontScaleTokens.body;
