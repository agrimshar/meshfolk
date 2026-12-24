import { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { useReducedMotion, useTheme } from '@/theme';

/**
 * How the parts of Network come and go: a plain fade on every device, shorter with Reduce Motion. A
 * row that joins a list also rises (useListMotion).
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
