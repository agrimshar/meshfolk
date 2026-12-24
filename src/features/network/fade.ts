import { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { useReducedMotion, useTheme } from '@/theme';

/**
 * How the parts of Network come and go: a plain fade, shorter with Reduce Motion. Not
 * useListMotion().entering: on the web Reanimated leaves a view that enters with its own first
 * values at `position: absolute`, so it drops out of the row it stands in.
 */
export function useFade() {
  const { motion } = useTheme();
  const reduced = useReducedMotion();
  const duration = reduced ? motion.durations.reduced : motion.durations.standard;
  return {
    entering: FadeIn.duration(duration).easing(motion.easings.standard).reduceMotion(ReduceMotion.Never),
    exiting: FadeOut.duration(reduced ? motion.durations.reduced : motion.durations.listOut)
      .easing(motion.easings.fade)
      .reduceMotion(ReduceMotion.Never),
  };
}
