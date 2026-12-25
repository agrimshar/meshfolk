import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { useQuietFill } from './ground';

/**
 * Someone is typing (.mf-typing): a small bubble on the left, height 40, padding 0 16,
 * `radius-md`, the quiet fill of the other person's bubbles, three 6px `on-surface-variant`
 * dots 4px apart.
 * Each dot rises 4px and goes from 45% to 100% opacity and back, 1.2s loop
 * (theme.motion.durations.typingLoop), the second and third 0.15s later
 * (typingStagger), ease in-out, on the UI thread (Reanimated).
 * Reduce Motion: dots hold still at 70%.
 * Role status, label "{name} is typing" (always, direct and group: "Sam is typing"). It can be
 * found, but it is not announced: it comes and goes too often, and the message itself is.
 *
 * The chat screen shows it below the newest message while Realtime presence says the
 * other person is typing, and hides it when their message arrives or after
 * durations.typingTimeout (5s) with no event.
 *
 * Used by: 13-DirectChat.
 */
export type TypingDotsProps = {
  name: string;
};

/** CSS `ease-in-out`: cubic-bezier(0.42, 0, 0.58, 1), the curve of .mf-typing > i. */
const easeInOut = Easing.bezier(0.42, 0, 0.58, 1);

export function TypingDots({ name }: TypingDotsProps): ReactNode {
  const theme = useTheme();
  const quietFill = useQuietFill();
  return (
    <View
      accessible
      role="status"
      aria-live="off"
      aria-label={`${name} is typing`}
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1],
        height: 40,
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors[quietFill],
      }}
    >
      <TypingDot index={0} />
      <TypingDot index={1} />
      <TypingDot index={2} />
    </View>
  );
}

/**
 * One dot (.mf-typing > i). The keyframes: rest at 0%, 60% and 100%, peak at 30% (up 4px,
 * full opacity). The loop is 1.2s; the peak is the first 30% up, the next 30% down, then
 * rest for the last 40%.
 */
function TypingDot({ index }: { index: number }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { typingLoop, typingStagger } = theme.motion.durations;
  const phase = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(phase);
      phase.set(0);
      return undefined;
    }
    const leg = typingLoop * 0.3;
    phase.set(
      withDelay(
        typingStagger * index,
        withRepeat(
          withSequence(
            withTiming(1, { duration: leg, easing: easeInOut }),
            withTiming(0, { duration: leg, easing: easeInOut }),
            withTiming(0, { duration: typingLoop - 2 * leg }),
          ),
          -1,
        ),
      ),
    );
    return () => cancelAnimation(phase);
  }, [reduceMotion, index, typingLoop, typingStagger, phase]);

  const animatedStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 0.7 }
      : { opacity: 0.45 + 0.55 * phase.get(), transform: [{ translateY: -4 * phase.get() }] },
  );

  return (
    <Animated.View
      style={[
        { width: 6, height: 6, borderRadius: theme.radius.pill, backgroundColor: theme.colors.onSurfaceVariant },
        animatedStyle,
      ]}
    />
  );
}
