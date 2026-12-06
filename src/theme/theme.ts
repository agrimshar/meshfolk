// The typed theme: Cream (light) and Olive night (dark). Built from tokens.generated.ts
// (do not edit that file; run `npm run design:sync`) plus the few values the design uses
// that are not tokens, each with its source.
//
// Read it with useTheme() from @/theme. Components never contain a hex value or a font
// name: everything comes from here.
import { glassFills } from './glassFill';
import { durations, easings, springs } from './motion';
import { blurTokens, colorTokens, radiusTokens, shadowTokens, spaceTokens } from './tokens.generated';
import { MAX_FONT_SCALE, textVariants } from './type';

export type ColorScheme = 'light' | 'dark';

/** Colours that the design uses but tokens.json does not name. */
const extraColors = {
  light: {
    /** Camera screens (Scan, Camera access off) ground: Scan.html, CameraOff.html. Dark in both themes. */
    cameraGround: '#14170d',
    /** Icon on the solid accent send button: meshfolk.css .mf-iconbtn--solid. */
    onAccent: '#f3f7f7',
    /** Scan: the dark veil around the viewfinder hole (F11). Flat, no gradient. The same in both themes. */
    cameraOverlay: 'rgba(0, 0, 0, 0.55)',
    /** Scan: Cream, for the viewfinder brackets and the words over the camera (F11). */
    onCamera: colorTokens.light.surface,
  },
  dark: {
    cameraGround: '#14170d',
    onAccent: '#f3f7f7',
    /** Scan: the dark veil around the viewfinder hole (F11). Flat, no gradient. The same in both themes. */
    cameraOverlay: 'rgba(0, 0, 0, 0.55)',
    /** Scan: Cream, for the viewfinder brackets and the words over the camera (F11). */
    onCamera: colorTokens.light.surface,
  },
} as const;

/**
 * Paper (the owner's frames 2.4 to 2.6, 6 December). The ground of every screen is `surface`
 * with two soft corner tints and a grain tile (Screen). The profile screens carry a torn
 * band with hatch lines (PaperBand). The two corner tints are the one exception to "no
 * gradients": the owner asked for them. Every colour here is a token.
 */
const paper = {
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

export type ColorToken = keyof (typeof colorTokens)['light'] | keyof (typeof extraColors)['light'];
export type Colors = Record<ColorToken, string>;

/** Spacing scale, named after the tokens: space[4] is `space-4` (16px). */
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
} as const;

function buildTheme(scheme: ColorScheme) {
  const colors: Colors = { ...colorTokens[scheme], ...extraColors[scheme] };
  const shadow = shadowTokens[scheme];
  const ring = `0 0 0 1px ${colors.outline}`;
  return {
    scheme,
    colors,
    type: textVariants,
    maxFontScale: MAX_FONT_SCALE,
    space,
    radius,
    layout,
    icon,
    motion: { durations, easings, springs },
    /** The paper ground and the profile band (see `paper` above). */
    paper: paper[scheme],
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
      edge: shadow.edge,
      ring,
      ringAndFloat: `${ring}, ${shadow.float}`,
    },
    shadow,
  };
}

export const themes = {
  light: buildTheme('light'),
  dark: buildTheme('dark'),
} as const;

export type Theme = ReturnType<typeof buildTheme>;
