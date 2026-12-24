// The design tokens, version 6: the generated ones (mf/, version 5, read only) with this
// file merged over them. A new or changed token goes here, never in tokens.generated.ts.
// Pure data (no React Native), so contrast.test.ts and tokens.test.ts check it in Node.
//
// The palette stays earth and ink: cream paper, olive ink, moss, ochre, brick, dusk blue.
import * as generated from './tokens.generated';

export { blurTokens, radiusTokens, shadowTokens } from './tokens.generated';

export const tokensVersion = 6;

/**
 * Fills, and what each may sit on:
 * - `fillOnGround`: tonal buttons, segment tracks and chips on the paper. `surfaceContainerHigh`
 *   is the same step inside a card or popup (1.24:1 there, 1.04 on light paper).
 * - `controlOutline`: the 1.5px line of a field, an empty checkbox, radio or switch. 3:1 on
 *   every fill. `outline` is for hairlines and dividers only.
 * - Tones (`positive`, `caution`, `danger`, `info`): the tone itself is a text and icon colour
 *   and a solid fill (`onX` on it); `xContainer` with `onXContainer` is the quiet pair. Always
 *   with a word or an icon, never by colour alone. `error` is the old name of `danger`.
 */
const lightColors = {
  /** Was #5f614b (3.87 on the band, 4.38 on the new fill). */
  onSurfaceVariant: '#53553f',
  onAccent: '#fbf8f1',
  fillOnGround: '#d9d2b9',
  controlOutline: '#74775a',
  positive: '#3a6340',
  onPositive: '#fbf8f1',
  positiveContainer: '#d2e0c4',
  onPositiveContainer: '#23421f',
  caution: '#7a5210',
  onCaution: '#fbf8f1',
  cautionContainer: '#f0dcae',
  onCautionContainer: '#55390a',
  danger: '#9c2f22',
  onDanger: '#fbf8f1',
  dangerContainer: '#f2d3c4',
  onDangerContainer: '#7a1f16',
  info: '#3a5b68',
  onInfo: '#fbf8f1',
  infoContainer: '#d0dedd',
  onInfoContainer: '#213f4a',
  error: '#9c2f22',
} as const;

const darkColors = {
  onSurfaceVariant: generated.colorTokens.dark.onSurfaceVariant,
  /** Was #f3f7f7 (2.47): the Send icon now reads as ink on moss. */
  onAccent: '#1c1f13',
  fillOnGround: '#363c29',
  controlOutline: '#92957b',
  positive: '#add09a',
  onPositive: '#14270f',
  positiveContainer: '#2b4426',
  onPositiveContainer: '#d3e8c4',
  caution: '#e6c07a',
  onCaution: '#33230a',
  cautionContainer: '#4a3814',
  onCautionContainer: '#f5dca6',
  danger: '#ffb6a1',
  onDanger: '#3b0d08',
  dangerContainer: '#5a2a1f',
  onDangerContainer: '#ffdccf',
  info: '#adcad4',
  onInfo: '#0f262e',
  infoContainer: '#294149',
  onInfoContainer: '#d0e3e8',
  error: '#ffb6a1',
} as const satisfies Record<keyof typeof lightColors, string>;

/** The camera screens (Scan, Camera access off): dark in both schemes. */
const cameraColors = {
  /** The ground: Scan.html, CameraOff.html. */
  cameraGround: '#14170d',
  /** The dark veil around the viewfinder hole (F11). Flat, no gradient. */
  cameraOverlay: 'rgba(0, 0, 0, 0.55)',
  /** Cream, for the viewfinder brackets and the words over the camera (F11). */
  onCamera: generated.colorTokens.light.surface,
} as const;

export const colorTokens = {
  light: { ...generated.colorTokens.light, ...cameraColors, ...lightColors },
  dark: { ...generated.colorTokens.dark, ...cameraColors, ...darkColors },
} as const;

export type ColorToken = keyof (typeof colorTokens)['light'];
export type Tone = 'positive' | 'caution' | 'danger' | 'info';

/** The colour names of each tone, for a `tone` prop: `toneColors[tone].container`. */
export const toneColors = {
  positive: { solid: 'positive', onSolid: 'onPositive', container: 'positiveContainer', onContainer: 'onPositiveContainer' },
  caution: { solid: 'caution', onSolid: 'onCaution', container: 'cautionContainer', onContainer: 'onCautionContainer' },
  danger: { solid: 'danger', onSolid: 'onDanger', container: 'dangerContainer', onContainer: 'onDangerContainer' },
  info: { solid: 'info', onSolid: 'onInfo', container: 'infoContainer', onContainer: 'onInfoContainer' },
} as const satisfies Record<Tone, Record<'solid' | 'onSolid' | 'container' | 'onContainer', ColorToken>>;

/**
 * Glass where nothing blurs (Android, Reduce Transparency, an old browser). Its own colours,
 * close to what the blurred glass looks like, so a field, a chip or a button inside a popup
 * never has the popup's fill and disappears.
 */
export const flatGlassTokens = {
  light: { regular: '#f9f6ec', strong: '#faf7ee' },
  dark: { regular: '#2c3121', strong: '#222617' },
} as const;

/**
 * Paper (the owner's frames 2.4 to 2.6, 6 December). The ground of every screen is `surface`
 * with two soft corner tints and a grain tile (Screen). The profile screens carry a torn
 * band with hatch lines (PaperBand). The two corner tints are the one exception to "no
 * gradients": the owner asked for them. Every colour here is a token.
 */
export const paperTokens = {
  light: {
    /** Top left corner: an ellipse 90% of the width by 45% of the height, this colour at `opacity` in the corner, clear at its edge. */
    tintTopLeft: { color: colorTokens.light.tintFog, opacity: 0.3 },
    /** Bottom right corner: an ellipse 80% of the width by 40% of the height. */
    tintBottomRight: { color: colorTokens.light.tintTan, opacity: 0.24 },
    /** Opacity of the grain tile (assets/paper/grain@2x.png, an 80pt tile). */
    grainOpacity: 1,
    /** The torn band at the top of a profile screen, and its hatch lines. */
    band: colorTokens.light.tintFog,
    bandHatch: colorTokens.light.tintSlate,
    bandHatchOpacity: 0.22,
  },
  dark: {
    tintTopLeft: { color: colorTokens.dark.tintSlate, opacity: 0.2 },
    tintBottomRight: { color: colorTokens.dark.tintTan, opacity: 0.06 },
    grainOpacity: 0.5,
    band: colorTokens.dark.primaryContainer,
    bandHatch: colorTokens.dark.accent,
    bandHatchOpacity: 0.3,
  },
} as const;

/**
 * What a press and a disabled control look like.
 * - `pressed`: opacity of a filled shape under a finger (button, chip, toggle).
 * - `pressedQuiet`: opacity of a bare icon or line of text under a finger.
 * - `disabled`: opacity of a control that cannot be pressed.
 * - `pressedLayer`: a flat wash behind a row that is pressed, in place of fading its words.
 */
export const stateTokens = {
  light: { pressed: 0.85, pressedQuiet: 0.7, disabled: 0.38, pressedLayer: 'rgba(47, 52, 32, 0.08)' },
  dark: { pressed: 0.85, pressedQuiet: 0.7, disabled: 0.38, pressedLayer: 'rgba(244, 239, 228, 0.1)' },
} as const;

/** Line widths. hairline: dividers and card edges. control: fields, outlined buttons, empty checkboxes. selected: the picked one, the QR frame, the focus ring. */
export const strokeTokens = { hairline: 1, control: 1.5, selected: 2 } as const;

/** Spacing: the generated 4px steps plus 6, 10, 20 and 40, named the same way (`space[2.5]` is 10). */
export const spaceTokens = { ...generated.spaceTokens, '1.5': 6, '2.5': 10, '5': 20, '10': 40 } as const;

/**
 * Stacking, back to front, inside one screen. Popups and the tour open in their own window
 * on a phone; `popup` and `toast` are for the web, where they share the page.
 */
export const layerTokens = { ground: 0, content: 1, chrome: 2, scrim: 3, popup: 4, toast: 5 } as const;

/**
 * An icon on a tile: the start of a list row or a card about a thing. A tile is a rounded
 * square; a circle is always a person. `box` and `radius` size the tile, `icon` the icon.
 */
export const iconTileTokens = {
  sm: { box: 32, icon: 18, radius: 10 },
  md: { box: 40, icon: 20, radius: 12 },
  lg: { box: 56, icon: 24, radius: 16 },
} as const;

export type TypeSpec = { family: 'sans' | 'serif'; weight: number; fontSize: number; lineHeight: number; letterSpacing: number };

const serif = (fontSize: number, lineHeight: number, letterSpacing: number): TypeSpec => ({ family: 'serif', weight: 600, fontSize, lineHeight, letterSpacing });
const sans = (weight: 400 | 500, fontSize: number, lineHeight: number, letterSpacing = 0): TypeSpec => ({ family: 'sans', weight, fontSize, lineHeight, letterSpacing });

/** The serif ladder: four steps, each clearly larger than the last. */
const stat = serif(40, 44, -0.8);
const hero = serif(34, 40, -0.51);
const screenTitle = serif(28, 34, -0.28);
const popupTitle = serif(24, 30, -0.24);

export const typeTokens = {
  /** One number that is the point of the screen or card. Serif 40/44. */
  stat,
  /** The line that opens the app and each onboarding step. Serif 34/40. */
  hero,
  /** The title of a screen, a person's name on their screen, an empty state. Serif 28/34. */
  screenTitle,
  /** The title of a popup, or of a large section on a screen. Serif 24/30. */
  popupTitle,
  /** The head of a group of rows or cards. Sans 20/26 medium. */
  sectionHead: sans(500, 20, 26),
  heading: generated.typeTokens.heading,
  /** Text people read: sentences, messages, fields. */
  body: generated.typeTokens.body,
  bodyStrong: generated.typeTokens.bodyStrong,
  label: generated.typeTokens.label,
  caption: generated.typeTokens.caption,
  /** The word under a tab's icon. Sans 12/16 medium. */
  tabLabel: sans(500, 12, 16),

  // Component sizes from meshfolk.css that are not tokens there.
  /** .mf-row__sub, .mf-card__sub, .mf-tip, .mf-starter: secondary lines. Sans 14/20 regular. */
  bodySmall: sans(400, 14, 20),
  /** .mf-status, .mf-note__by, .mf-bubble__by, .mf-qr__timer, .mf-fail, .mf-tip__foot buttons. Sans 12/16 medium. */
  captionStrong: sans(500, 12, 16),
  /** .mf-empty__body: the sentence under an empty-state title. Sans 15/22. */
  emptyBody: sans(400, 15, 22),
  /** .mf-menu__sub: the line under a menu item. Sans 13/18. */
  menuSub: sans(400, 13, 18),
  /** .mf-bloom-node: first names on the Network bloom. Sans 13/16 medium. */
  bloomName: sans(500, 13, 16),
  /** .mf-chain--lg .mf-chain__unknown: the "?" in the Ask popup chain. Sans 20. CSS asks 600, but the frames load only 400 and 500: browsers draw the 500 face with a synthetic bold (same width, heavier strokes), which native text cannot do. */
  chainMark: sans(500, 20, 20),

  // Older names, one step of the ladder each. New code uses the names above.
  numeral: stat,
  display: hero,
  title: screenTitle,
  profileName: screenTitle,
  wordmark: popupTitle,
} as const satisfies Record<string, TypeSpec>;

export type TextVariant = keyof typeof typeTokens;

/** How far each kind of text follows the person's text size. Each role keeps its order at its cap: a title is never smaller than the text under it. */
const FONT_SCALE = { text: 2, head: 1.8, title: 1.5, graph: 1.3, tab: 1.2 } as const;

export const fontScaleTokens: Record<TextVariant, number> = {
  body: FONT_SCALE.text,
  bodyStrong: FONT_SCALE.text,
  bodySmall: FONT_SCALE.text,
  emptyBody: FONT_SCALE.text,
  menuSub: FONT_SCALE.text,
  label: FONT_SCALE.text,
  caption: FONT_SCALE.text,
  captionStrong: FONT_SCALE.text,
  sectionHead: FONT_SCALE.head,
  heading: FONT_SCALE.head,
  stat: FONT_SCALE.title,
  hero: FONT_SCALE.title,
  screenTitle: FONT_SCALE.title,
  popupTitle: FONT_SCALE.title,
  numeral: FONT_SCALE.title,
  display: FONT_SCALE.title,
  title: FONT_SCALE.title,
  profileName: FONT_SCALE.title,
  wordmark: FONT_SCALE.title,
  chainMark: FONT_SCALE.title,
  // Names in the Network bloom sit in a fixed drawing; All people shows the same names at full size.
  bloomName: FONT_SCALE.graph,
  tabLabel: FONT_SCALE.tab,
};
