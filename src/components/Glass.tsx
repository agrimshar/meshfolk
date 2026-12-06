import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { useReduceTransparency } from '@/lib/accessibility';
import { useTheme } from '@/theme';

export type GlassProps = Omit<ViewProps, 'style'> & {
  /** `regular` (glass) for controls: tab bar, search bar, icon buttons, composer, glass buttons.
   *  `strong` (glass-strong) for panels people read: popups, tips. @default 'regular' */
  strength?: 'regular' | 'strong';
  /** Adds shadow-float. True for anything over scrolling content: tab bar, composer, popups, tips. @default false */
  float?: boolean;
  /** Corner radius. Glass is always rounded: theme.radius.pill (controls), xl (popups), md (tips). */
  radius: number;
  /** Layout and size of the glass shape (height, padding, flex). Never a background. */
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * Whether glass can blur here.
 * - iOS and web: yes, unless Reduce Transparency is on.
 * - Android: flat. expo-blur on Android needs every blurred screen wrapped in a
 *   BlurTargetView; the design allows the flat fallback (Glass README), so the app uses
 *   it on Android until that wiring is worth its cost on mid-range phones.
 */
export function useGlassBlur(): boolean {
  const reduceTransparency = useReduceTransparency();
  if (reduceTransparency) return false;
  return Platform.OS === 'ios' || Platform.OS === 'web';
}

/**
 * Liquid glass (.mf-glass, .mf-glass--strong, .mf-glass--float): a translucent fill,
 * the content behind it blurred (24px, 160% saturation), a lit top edge, a 1px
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
  const fill = blur
    ? strength === 'strong'
      ? theme.colors.glassStrong
      : theme.colors.glass
    : theme.colors.surfaceContainerHigh;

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
            blur && Platform.OS === 'web' ? webBackdrop(theme.glass.webBackdropFilter) : null,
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

/** react-native-web passes backdropFilter through to CSS (with the -webkit- prefix). */
function webBackdrop(filter: string): ViewStyle {
  return { backdropFilter: filter } as unknown as ViewStyle;
}
