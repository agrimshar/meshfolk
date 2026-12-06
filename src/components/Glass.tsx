import { BlurView } from 'expo-blur';
import { useSyncExternalStore, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { useReduceTransparency } from '@/lib/accessibility';
import { webSupportsBackdropFilter } from '@/lib/platform';
import { themes, useTheme } from '@/theme';

export type GlassProps = Omit<ViewProps, 'style'> & {
  /** `regular` (glass) for controls: tab bar, search bar, icon buttons, composer, glass buttons.
   *  `strong` (glass-strong) for panels people read: popups, the tour card. @default 'regular' */
  strength?: 'regular' | 'strong';
  /** Adds shadow-float. True for anything over scrolling content: tab bar, composer, popups, the tour card. @default false */
  float?: boolean;
  /** Corner radius. Glass is always rounded: theme.radius.pill (controls), xl (popups), lg (the tour card). */
  radius: number;
  /** Layout and size of the glass shape (height, padding, flex). Never a background. */
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

const noSubscription = () => () => {};

/**
 * Whether glass can blur here.
 * - iOS: yes, unless Reduce Transparency is on.
 * - Web: when the browser has backdrop-filter (either spelling) and Reduce Transparency
 *   is off. The static HTML assumes yes; the check runs once hydrated.
 * - Android: flat. expo-blur on Android needs every blurred screen wrapped in a
 *   BlurTargetView; the design allows the flat fallback (Glass README), so the app uses
 *   it on Android until that wiring is worth its cost on mid-range phones.
 */
export function useGlassBlur(): boolean {
  const reduceTransparency = useReduceTransparency();
  const webBackdrop = useSyncExternalStore(noSubscription, webSupportsBackdropFilter, () => true);
  if (reduceTransparency) return false;
  if (Platform.OS === 'web') return webBackdrop;
  return Platform.OS === 'ios';
}

/**
 * Liquid glass (.mf-glass, .mf-glass--strong, .mf-glass--float): a fill at least 0.86 opaque (theme.glass.fill, so text keeps 4.5:1 even where nothing blurs), the content behind it blurred (24px; 140% saturation on web), a lit top edge, a 1px
 * `outline` ring, and shadow-float when it floats.
 *
 * Only chrome that floats is glass. Never a card. No tint, no gradient inside.
 * Fallback (Android, Reduce Transparency, no blur): flat `surface-container-high` with
 * the same ring and edge.
 *
 * Layers, back to front: ring + float shadow (outer box-shadow) -> blur -> fill ->
 * lit edge (inset box-shadow) -> children.
 */
export function Glass({ strength = 'regular', float = false, radius, style, children, ...rest }: GlassProps) {
  const theme = useTheme();
  const blur = useGlassBlur();
  const fill = blur ? theme.glass.fill[strength] : theme.colors.surfaceContainerHigh;

  return (
    <View
      {...rest}
      style={[
        { borderRadius: radius, boxShadow: float ? theme.glass.ringAndFloat : theme.glass.ring },
        webStacking.outer,
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }, webStacking.layer]}
      >
        {blur && Platform.OS === 'ios' ? (
          <BlurView tint={theme.glass.blurTint} intensity={IOS_BLUR_INTENSITY} style={StyleSheet.absoluteFill} />
        ) : null}
        <View
          style={[
            StyleSheet.absoluteFill,
            // The radius is repeated here: browsers clip a backdrop filter to the element's
            // own radius, not to a rounded parent, so without it the corners blur the shadow.
            { backgroundColor: fill, borderRadius: radius },
            blur && Platform.OS === 'web' ? webBlur.fill : null,
          ]}
        />
        <View style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: theme.glass.edge }]} />
      </View>
      {children}
    </View>
  );
}

/**
 * Web: an absolutely positioned layer paints above in-flow siblings (a bare <svg> icon),
 * so the glass layer goes behind the children inside the glass's own stacking context.
 * Native already paints later children on top.
 */
const webStacking =
  Platform.OS === 'web'
    ? StyleSheet.create({ outer: { zIndex: 0 }, layer: { zIndex: -1 } })
    : { outer: null, layer: null };

/** iOS UIVisualEffectView strength that reads closest to CSS blur(24px) under our fill. */
const IOS_BLUR_INTENSITY = 60;

/**
 * Web: the backdrop filter as a static style, so react-native-web writes both
 * `backdrop-filter` and `-webkit-backdrop-filter` (Safari 17 and older read only the
 * second). Inline styles skip that prefixer. The filter is the same in both schemes.
 */
const webBlur =
  Platform.OS === 'web'
    ? StyleSheet.create({ fill: { backdropFilter: themes.light.glass.webBackdropFilter } as unknown as ViewStyle })
    : { fill: null };
