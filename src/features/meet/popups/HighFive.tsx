import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

import { monsterScenes } from '@/assets/monsters';
import { Figure } from '@/components';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

/** Connected.html: the highfive scene is 180px tall there. */
const HEIGHT = 180;
/** Where the two hands meet, as a share of the drawing's width (highfive.svg). */
const HANDS_AT = 0.47;

/**
 * The `highfive` scene on Connected (17, 55) and on the page of a scanned code. Design README,
 * Motion: "the two monsters of highfive slide in from each side over 480ms with a spring". Fix
 * F12: the scene also drops in from 24px above and fades in, `delay` ms after the card starts to
 * open (80). The scene is one drawing, so it is shown twice, each copy clipped to one side of
 * where the hands meet, and each side springs in from its edge of the box. With Reduce Motion the scene stands still (the
 * popup itself fades in). Decorative, like every Figure.
 */
export function HighFive({
  height = HEIGHT,
  delay = 0,
  style,
}: {
  /** @default 180 */
  height?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const scene = monsterScenes.highfive;
  const width = Math.round((height * scene.width) / scene.height);
  const split = Math.round(width * HANDS_AT);
  const lift = theme.space[6];

  // apart 1: each side outside the box; 0: together. drop 0: 24px up; 1: in place.
  const apart = useSharedValue(reduceMotion ? 0 : 1);
  const drop = useSharedValue(reduceMotion ? 1 : 0);
  const shown = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) return;
    const { durations, easings, springs } = theme.motion;
    // A little bounce where the hands meet, small enough that the two sides barely overlap.
    apart.set(withDelay(delay, withSpring(0, { duration: durations.connected, dampingRatio: 0.85 })));
    drop.set(withDelay(delay, withSpring(1, springs.highfiveDrop)));
    shown.set(withDelay(delay, withTiming(1, { duration: durations.standard, easing: easings.standard })));
  }, [apart, drop, shown, delay, reduceMotion, theme.motion]);

  const dropStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: (drop.get() - 1) * lift }],
  }));
  const leftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -split * apart.get() }] }));
  const rightStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (width - split) * apart.get() }] }));

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width, height, flexDirection: 'row', overflow: 'hidden', alignSelf: 'center' }, style, dropStyle]}
    >
      <Animated.View style={[{ width: split, height, overflow: 'hidden' }, leftStyle]}>
        <Figure scene="highfive" height={height} />
      </Animated.View>
      <Animated.View style={[{ width: width - split, height, overflow: 'hidden' }, rightStyle]}>
        <Figure scene="highfive" height={height} style={{ marginLeft: -split }} />
      </Animated.View>
    </Animated.View>
  );
}
