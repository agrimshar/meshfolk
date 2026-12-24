// The typed theme: Cream (light) and Olive night (dark). Built from the tokens, version 6:
// tokens.extended.ts merged over tokens.generated.ts (do not edit that one; run
// `npm run design:sync`), plus layout values, each with its source. Which text may sit on
// which fill: contrast.ts.
//
// Read it with useTheme() from @/theme. Components never contain a hex value or a font
// name: everything comes from here.
import { glassFills } from './glassFill';
import { durations, easings, springs } from './motion';
import {
  blurTokens,
  colorTokens,
  flatGlassTokens,
  fontScaleTokens,
  iconTileTokens,
  layerTokens,
  paperTokens,
  radiusTokens,
  shadowTokens,
  spaceTokens,
  stateTokens,
  strokeTokens,
  type ColorToken,
  type Tone,
} from './tokens.extended';
import { MAX_FONT_SCALE, textStyles } from './type';

export type ColorScheme = 'light' | 'dark';

export type { ColorToken, Tone };
export type Colors = Record<ColorToken, string>;

/** Spacing scale, named after the tokens: space[4] is `space-4` (16px), space[2.5] is 10px. */
export type SpaceStep = keyof typeof spaceTokens;
export const space = Object.fromEntries(
  Object.entries(spaceTokens).map(([k, v]) => [Number(k), v]),
) as { [K in SpaceStep as K extends `${infer N extends number}` ? N : never]: number };

/** Radii: sm 12, md 16, lg 24, xl 36, pill 999. */
export const radius = radiusTokens;

/** Layout facts from the design README and the 390 by 844 frames. */
export const layout = {
  /** The frames are drawn at this size. */
  frame: { width: 390, height: 844 },
  /**
   * The frames assume an iPhone with a 47px status bar and a 34px home indicator.
   * Screen pads `designValue + max(0, deviceInset - designInset)`, so a frame's padding
   * is kept exactly on web and grows only where a device inset is taller.
   */
  designInsets: { top: 47, bottom: 34 },
  /** Web and tablets: the phone layout in a column this wide, centred on `surface` (handoff F10: 480). */
  phoneColumn: 480,
  /**
   * Handoff F10's narrow screen: under this window width faces get smaller and gaps tighter.
   * Users: ChatHeader, IntroChain. NetworkGraph's COMPACT_WIDTH is the same rule.
   */
  compactWidth: 360,
  /**
   * Under this window width a request row puts its time and status under the text (PersonRow
   * `stackOnNarrow`, fixes F25 at 320). Beside the status, "You asked Priya" (115px) next to
   * "Accepted" (102px) needs a 370px window; 375 keeps the frame's row on an iPhone SE.
   */
  rowStackWidth: 375,
  /**
   * Meet on a short window: the code (240 in the frame) may shrink to this, and no further,
   * so Scan opens above the tab bar (src/features/meet/meetLayout.ts). 80% of the frame's code:
   * a link of up to 84 characters (EXPO_PUBLIC_WEB_URL up to 38, https://meshfolk.expo.app is
   * 25) is 49 modules, 3.7px a module here (4.6 at 240); the 1.2-module quiet zone and the
   * centre disc scale with it. tests/e2e/qrcode-scan.mjs reads those codes at this size; a
   * longer origin makes a denser code that it reads at 240 only.
   * Users: src/features/meet/useMeetLayout.ts, the QRCode and QRFrame gallery sections.
   */
  meetCodeMin: 192,
  /** From this text size on (useFontScale) a row stacks: what stood at its end moves under its text. */
  largeText: 1.3,
  /** Minimum touch target (space-12). */
  minTouch: spaceTokens['12'],
  tabBar: {
    height: 64,
    /** Distance from the left and right screen edges (space-6). */
    sideInset: spaceTokens['6'],
    /** Distance from the bottom of the frame (Meet.html: bottom 28px). */
    bottom: 28,
  },
  /** End padding of lists that scroll under the tab bar (.mf-scroll, .mf-people-list). */
  tabBarClearance: 132,
  /** Web only: the fade at the top and bottom of lists under the tab bar (.mf-scroll mask-image). A mask, not a visible gradient. */
  listFadeMask:
    'linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 168px), transparent calc(100% - 72px))',
  /** Web only: the same fade with no tab bar under the list (iOS Safari's keyboard is up, so the bar is hidden): the top only. */
  listFadeMaskTop: 'linear-gradient(to bottom, transparent 0, #000 12px)',
  /** Web only: the same for a chat, which runs under its composer: all there `from` px above the bottom, gone `to` px above it. */
  threadFadeMask: (from: number, to: number) =>
    `linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - ${from}px), transparent calc(100% - ${to}px))`,
  /** Network: the "All people" pill sits this far from the bottom of the frame (.mf-allpeople). */
  allPeopleBottom: 108,
  /** Composer floats this far from the bottom (chat HTML: bottom 28px) and the thread ends this far above (padding-bottom 108px). */
  composerBottom: 28,
  composerClearance: 108,
  /**
   * decided: toasts float this far from the bottom of the frame: 12px (space-3) above the
   * All people pill (bottom 108, Button sm 48px). That clears the tab bar and the chat
   * composer too. If a later brief moves the pill, move this with it.
   */
  toastBottom: 168,
} as const;

/** Lucide icons: 24px, 1.75 stroke, round caps (README, Icons). */
export const icon = {
  size: { md: 24, sm: 18, close: 20, empty: 36, ai: 20 },
  strokeWidth: 1.75,
  /** An icon on a tile, at the start of a row. A tile is a rounded square; a circle is a person. */
  tile: iconTileTokens,
} as const;

function buildTheme(scheme: ColorScheme, typeScale: number) {
  const colors: Colors = colorTokens[scheme];
  const shadow = shadowTokens[scheme];
  const ring = `0 0 0 1px ${colors.outline}`;
  return {
    scheme,
    colors,
    /** Text styles. On the web they already include the browser's font size, so a height read from `lineHeight` grows with the words. */
    type: textStyles(typeScale),
    /** The cap for text people read and type (2): fields, labels, messages. */
    maxFontScale: MAX_FONT_SCALE,
    /** The cap of each text style. <Text> applies it; a raw TextInput or Animated.Text passes `maxFontSizeMultiplier` itself. */
    fontScaleCaps: fontScaleTokens,
    space,
    radius,
    /** Line widths: hairline 1, control 1.5, selected 2. */
    stroke: strokeTokens,
    /** Pressed and disabled opacities, and the wash behind a pressed row. */
    state: stateTokens[scheme],
    /** zIndex, back to front. */
    layer: layerTokens,
    layout,
    icon,
    motion: { durations, easings, springs },
    /** The paper ground and the profile band (see paperTokens). */
    paper: paperTokens[scheme],
    /**
     * Glass recipe (Glass README): fill + backdrop blur + lit top edge + 1px ring,
     * plus shadow-float when it floats over scrolling content. Strings are CSS
     * box-shadow syntax, which React Native 0.88 (`boxShadow`) and the web both read.
     */
    glass: {
      blurRadius: blurTokens.glass,
      /** Backdrop filter on web: 24px blur, 140% saturation (handoff F2; meshfolk.css has 160%). Same in both schemes. */
      webBackdropFilter: `blur(${blurTokens.glass}px) saturate(140%)`,
      /** expo-blur tint on iOS. */
      blurTint: scheme === 'dark' ? ('dark' as const) : ('light' as const),
      /** Fill where glass blurs (iOS, web with backdrop-filter): 0.86 or more opaque (glassFill.ts). */
      fill: glassFills(scheme),
      /** Fill where glass does not blur (Android, Reduce Transparency). No field, chip or button inside glass has this colour. */
      flat: flatGlassTokens[scheme],
      edge: shadow.edge,
      ring,
      ringAndFloat: `${ring}, ${shadow.float}`,
    },
    shadow,
  };
}

export type Theme = ReturnType<typeof buildTheme>;

export const themes = {
  light: buildTheme('light', 1),
  dark: buildTheme('dark', 1),
} as const;

const scaled = new Map<string, Theme>();

/** The theme with its text grown by `typeScale` (web only, see textStyles). The same object for the same arguments. */
export function themeFor(scheme: ColorScheme, typeScale: number): Theme {
  if (typeScale === 1) return themes[scheme];
  const key = `${scheme} ${typeScale}`;
  const theme = scaled.get(key) ?? buildTheme(scheme, typeScale);
  scaled.set(key, theme);
  return theme;
}
