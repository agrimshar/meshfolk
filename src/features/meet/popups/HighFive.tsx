import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { monsterScenes } from '@/assets/monsters';
import { Figure } from '@/components';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

/** Connected.html: the highfive scene is 180px tall. */
const HEIGHT = 180;
/** Where the two hands meet, as a share of the drawing's width (highfive.svg). */
const HANDS_AT = 0.47;

/**
 * The `highfive` scene on Connected (17, 55). Design README, Motion: "the two monsters of
 * highfive slide in from each side over 480ms with a spring". The scene is one drawing, so
 * it is shown twice, each copy clipped to one side of where the hands meet, and each side
 * springs in from its edge of the box. With Reduce Motion the scene stands still (the popup
 * itself fades in). Decorative, like every Figure.
 */
export function HighFive({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const scene = monsterScenes.highfive;
  const width = Math.round((HEIGHT * scene.width) / scene.height);
  const split = Math.round(width * HANDS_AT);

  // 1: each side outside the box; 0: together.
  const apart = useSharedValue(reduceMotion ? 0 : 1);
  useEffect(() => {
    if (reduceMotion) return;
    // A little bounce where the hands meet, small enough that the two sides barely overlap.
    apart.set(withSpring(0, { duration: theme.motion.durations.connected, dampingRatio: 0.85 }));
  }, [apart, reduceMotion, theme.motion.durations.connected]);

  const leftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -split * apart.get() }] }));
  const rightStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (width - split) * apart.get() }] }));

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width, height: HEIGHT, flexDirection: 'row', overflow: 'hidden', alignSelf: 'center' }, style]}
    >
      <Animated.View style={[{ width: split, height: HEIGHT, overflow: 'hidden' }, leftStyle]}>
        <Figure scene="highfive" height={HEIGHT} />
      </Animated.View>
      <Animated.View style={[{ width: width - split, height: HEIGHT, overflow: 'hidden' }, rightStyle]}>
        <Figure scene="highfive" height={HEIGHT} style={{ marginLeft: -split }} />
      </Animated.View>
    </View>
  );
}
