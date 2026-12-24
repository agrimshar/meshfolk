import { useEffect, type ComponentProps } from 'react';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion, useTheme } from '@/theme';

/**
 * A view that fades in once, when it mounts. On return from another screen or tab it simply stands
 * there; `entering` (useFade) would play again on the web, where a hidden screen starts its
 * animations anew each time it shows. `at` false: it is there at once.
 */
export function FadesIn({ at = true, style, ...props }: ComponentProps<typeof Animated.View> & { at?: boolean }) {
  const { durations, easings } = useTheme().motion;
  const reduced = useReducedMotion();
  const opacity = useSharedValue(at ? 0 : 1);
  useEffect(() => {
    opacity.set(
      withTiming(1, {
        duration: reduced ? durations.reduced : durations.standard,
        easing: easings.standard,
        reduceMotion: ReduceMotion.Never,
      }),
    );
  }, [opacity, reduced, durations, easings]);
  const fades = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View {...props} style={[style, fades]} />;
}
