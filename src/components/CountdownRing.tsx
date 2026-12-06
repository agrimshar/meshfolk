import type { ReactNode } from 'react';
import { useEffect } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';

/**
 * The small ring before "New code in 42s" (.mf-ring): a 20px react-native-svg, viewBox
 * 0 0 20 20, two circles at cx 10 cy 10 r 8, no fill, stroke width 3.
 * - Track: `on-surface` at opacity 0.14.
 * - Progress: `on-surface`, round caps, starting at 12 o'clock (rotate -90 about the
 *   centre), strokeDasharray `{C * fraction} {C}` with C = 2 * PI * 8 (50.27).
 *   42 of 60 seconds left draws 35.2 (the frame).
 * Between values the arc eases linearly over 1000ms (Reanimated animatedProps); with
 * Reduce Motion it jumps. Decorative: the text next to it says the time.
 *
 * Used by: 05-MeetFirst, 15-Meet, 17-Connected, 36-TipMeet, 54-MeetDark,
 * 55-ConnectedDark.
 */
export type CountdownRingProps = {
  /** 0 to 1: the share of time left. */
  fraction: number;
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const RADIUS = 8;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** The arc moves for one second between values: the code's timer ticks once a second. */
const DRAIN_MS = 1000;

export function CountdownRing({ fraction }: CountdownRingProps): ReactNode {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const target = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
  const progress = useSharedValue(target);

  useEffect(() => {
    progress.set(
      reduceMotion ? target : withTiming(target, { duration: DRAIN_MS, easing: theme.motion.easings.linear }),
    );
  }, [target, reduceMotion, progress, theme.motion.easings.linear]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDasharray: [CIRCUMFERENCE * progress.get(), CIRCUMFERENCE],
  }));

  return (
    <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" {...decorativeSvg}>
      <Circle
        cx={10}
        cy={10}
        r={RADIUS}
        stroke={theme.colors.onSurface}
        strokeWidth={3}
        opacity={0.14}
      />
      <AnimatedCircle
        cx={10}
        cy={10}
        r={RADIUS}
        stroke={theme.colors.onSurface}
        strokeWidth={3}
        strokeLinecap="round"
        transform="rotate(-90 10 10)"
        animatedProps={animatedProps}
      />
    </Svg>
  );
}
