// Text styles. Two sources, kept apart on purpose:
//
// 1. tokenTextVariants: the 8 type tokens in tokens.json (generated, via typeTokens).
// 2. componentTextVariants: sizes that meshfolk.css uses inside components but that are
//    not tokens (popup titles, row subtitles, ...). Each names the mf- class it comes from.
//
// Use <Text variant="..."> from @/components. Never write a font size in a component.
import { Platform, type TextStyle } from 'react-native';

import { sansFamilies } from './fontNames';
import { serifFamily } from './fonts';
import { typeTokens } from './tokens.generated';

type Family = 'sans' | 'serif';
type Spec = { family: Family; weight: number; fontSize: number; lineHeight: number; letterSpacing: number };

/**
 * Web only: meshfolk.css sets `-webkit-font-smoothing: antialiased` on body. Without it, macOS
 * browsers draw every glyph heavier (measured: 16% more ink for body text than the frames).
 */
const webSmoothing = Platform.OS === 'web' ? ({ WebkitFontSmoothing: 'antialiased' } as TextStyle) : null;

function fontFamilyFor(spec: Spec): string {
  if (spec.family === 'serif') {
    // The frames load only Source Serif 4 600, so a 500 (`numeral`) renders as 600 there too.
    if (spec.weight !== 500 && spec.weight !== 600) throw new Error(`No serif font file for weight ${spec.weight}`);
    return serifFamily(spec.fontSize);
  }
  const family = (sansFamilies as Record<number, string>)[spec.weight];
  if (!family) throw new Error(`No sans font file for weight ${spec.weight}`);
  return family;
}

function style(spec: Spec): TextStyle {
  return {
    fontFamily: fontFamilyFor(spec),
    fontSize: spec.fontSize,
    lineHeight: spec.lineHeight,
    letterSpacing: spec.letterSpacing,
    ...webSmoothing,
  };
}

const em = (value: number, size: number) => Math.round(value * size * 1000) / 1000;

/** The type tokens, 1:1 with tokens.json. */
const tokenSpecs = {
  display: typeTokens.display,
  numeral: typeTokens.numeral,
  title: typeTokens.title,
  heading: typeTokens.heading,
  body: typeTokens.body,
  bodyStrong: typeTokens.bodyStrong,
  label: typeTokens.label,
  caption: typeTokens.caption,
} satisfies Record<string, Spec>;

/** Component sizes from meshfolk.css that are not tokens. */
const componentSpecs = {
  /** .mf-profile-name: a person's name on a profile (Sam, Agrim). Serif 30/36. */
  profileName: { family: 'serif', weight: 600, fontSize: 30, lineHeight: 36, letterSpacing: em(-0.01, 30) },
  /** .mf-screen-title, .mf-empty__title: "Inbox", "Network", "Past requests", empty-state titles. Serif 26/32. */
  screenTitle: { family: 'serif', weight: 600, fontSize: 26, lineHeight: 32, letterSpacing: em(-0.01, 26) },
  /** .mf-popup__title: popup titles. Serif 24/30. */
  popupTitle: { family: 'serif', weight: 600, fontSize: 24, lineHeight: 30, letterSpacing: em(-0.01, 24) },
  /** .mf-wordmark: "meshfolk" on sign in. Serif 22/26. */
  wordmark: { family: 'serif', weight: 600, fontSize: 22, lineHeight: 26, letterSpacing: em(-0.01, 22) },
  /** .mf-row__sub, .mf-card__sub, .mf-tip, .mf-starter: secondary lines. Sans 14/20 regular. */
  bodySmall: { family: 'sans', weight: 400, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  /** .mf-tab__label, .mf-status, .mf-note__by, .mf-bubble__by, .mf-qr__timer, .mf-fail, .mf-tip__foot buttons. Sans 12/16 medium. */
  captionStrong: { family: 'sans', weight: 500, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  /** .mf-empty__body: the sentence under an empty-state title. Sans 15/22. */
  emptyBody: { family: 'sans', weight: 400, fontSize: 15, lineHeight: 22, letterSpacing: 0 },
  /** .mf-menu__sub: the line under a menu item. Sans 13/18. */
  menuSub: { family: 'sans', weight: 400, fontSize: 13, lineHeight: 18, letterSpacing: 0 },
  /** .mf-bloom-node: first names on the Network bloom. Sans 13/16 medium. */
  bloomName: { family: 'sans', weight: 500, fontSize: 13, lineHeight: 16, letterSpacing: 0 },
  /** .mf-chain--lg .mf-chain__unknown: the "?" in the Ask popup chain. Sans 20. CSS asks 600, but the frames load only 400 and 500: browsers draw the 500 face with a synthetic bold (same width, heavier strokes), which native text cannot do. */
  chainMark: { family: 'sans', weight: 500, fontSize: 20, lineHeight: 20, letterSpacing: 0 },
} satisfies Record<string, Spec>;

export const textVariants = {
  ...Object.fromEntries(Object.entries(tokenSpecs).map(([k, v]) => [k, style(v)])),
  ...Object.fromEntries(Object.entries(componentSpecs).map(([k, v]) => [k, style(v as Spec)])),
} as Record<keyof typeof tokenSpecs | keyof typeof componentSpecs, TextStyle>;

export type TextVariant = keyof typeof tokenSpecs | keyof typeof componentSpecs;

/** Dynamic Type and Android font scale are respected up to 130% (design README, Type). */
export const MAX_FONT_SCALE = 1.3;
