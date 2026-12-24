import { BlurView } from 'expo-blur';
import { useSyncExternalStore, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { useReduceTransparency } from '@/lib/accessibility';
import { webSupportsBackdropFilter } from '@/lib/platform';
import { themes, useTheme } from '@/theme';

import { CardGround } from './ground';

export type GlassProps = Omit<ViewProps, 'style'> & {
  /** `regular` (glass) for controls: tab bar, search bar, icon buttons, composer, glass buttons.
   *  `strong` (glass-strong) for panels people read: popups, the tour card. @default 'regular' */
  strength?: 'regular' | 'strong';
  /** Adds shadow-float. True for anything over scrolling content: tab bar, composer, popups, the tour card. @default false */
  float?: boolean;
  /** Corner radius. Glass is always rounded: theme.radius.pill (controls), xl (popups), lg (the tour card). */
  radius: number;
  /**
   * How much of the glass shows, 0 to 1, for a card that fades in or out (Popup, Toast). Never
   * put `opacity` on the glass or on a parent of it: a browser and iOS stop blurring while it is
   * below 1, and Chromium may not start again. `children` do not fade with it; fade them yourself.
   */
  fade?: SharedValue<number>;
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
 * Liquid glass (.mf-glass, .mf-glass--strong, .mf-glass--float): a fill at least 0.86 opaque
 * (theme.glass.fill, so text keeps 4.5:1 even where nothing blurs), the content behind it
 * blurred (24px; 140% saturation on web), a lit top edge, a 1px `outline` ring, and
 * shadow-float when it floats.
 *
 * Only chrome that floats is glass. Never a card. No tint, no gradient inside.
 * Where nothing blurs (Android, Reduce Transparency, an old browser) it is flat:
 * theme.glass.flat, a colour of its own, so a field or a chip on it never disappears. Same
 * ring and edge.
 *
 * `strong` is a ground of its own (ground.tsx): a tonal button or a chip on it takes the card's
 * quiet fill.
 *
 * Layers, back to front: ring + float shadow (outer box-shadow) -> blur -> fill ->
 * lit edge (inset box-shadow) -> children.
 */
export function Glass({ strength = 'regular', float = false, radius, fade, style, children, ...rest }: GlassProps) {
  const theme = useTheme();
  const blur = useGlassBlur();
  const fill = blur ? theme.glass.fill[strength] : theme.glass.flat[strength];
  const shape: ViewStyle = { borderRadius: radius };
  const outside: ViewStyle = { boxShadow: float ? theme.glass.ringAndFloat : theme.glass.ring };

  return (
    <View {...rest} style={[shape, fade ? null : outside, webStacking.outer, style]}>
      {fade ? <Layer fade={fade} style={[shape, outside, webStacking.layer]} /> : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, styles.clip, webStacking.layer]}>
        {blur && Platform.OS === 'ios' ? (
          <Layer fade={fade}>
            <BlurView tint={theme.glass.blurTint} intensity={IOS_BLUR_INTENSITY} style={StyleSheet.absoluteFill} />
          </Layer>
        ) : null}
        <Layer
          fade={fade}
          // The radius is repeated here: browsers clip a backdrop filter to the element's
          // own radius, not to a rounded parent, so without it the corners blur the shadow.
          style={[shape, { backgroundColor: fill }, blur && Platform.OS === 'web' ? webBlur.fill : null]}
        />
        <Layer fade={fade} style={[shape, { boxShadow: theme.glass.edge }]} />
      </View>
      {strength === 'strong' ? <CardGround>{children}</CardGround> : children}
    </View>
  );
}

type LayerProps = { fade?: SharedValue<number>; style?: StyleProp<ViewStyle>; children?: ReactNode };

/** One layer of the glass, the size of it. Each fades by itself, never their parent (see `fade`). */
function Layer({ fade, ...rest }: LayerProps) {
  if (fade) return <FadingLayer fade={fade} {...rest} />;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, rest.style]}>{rest.children}</View>;
}

function FadingLayer({ fade, style, children }: LayerProps & { fade: SharedValue<number> }) {
  const opacity = useAnimatedStyle(() => ({ opacity: fade.get() }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style, opacity]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });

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
