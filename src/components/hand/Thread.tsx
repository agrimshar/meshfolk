import { useEffect, useMemo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useReducedMotion, useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import { threadThrough } from './geometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Room above and below the line for its swing and its round ends. */
export const THREAD_SWAY = 12;

export type ThreadProps = {
  /** From the middle of one face to the middle of the next. */
  across: number;
  /** The same one always draws the same line. */
  seed: string;
  /** The thread is there. When it turns true, it draws itself. @default true */
  on?: boolean;
  /** It also draws itself when it first appears. @default false */
  draws?: boolean;
  /** ms before it starts. @default 0 */
  delay?: number;
  /** A dotted line where the thread will run: what has not happened yet. @default false */
  dotted?: boolean;
  /** Its place: half a face from the left, and half a face less THREAD_SWAY from the top, before the faces, so it runs behind them. */
  style?: StyleProp<ViewStyle>;
};

/**
 * The hand-drawn thread between two faces in a row (`accent`): who is joined to whom. It draws itself
 * once, from the left, in `durations.progress`; with Reduce Motion it is simply there. Used by
 * JoinedFaces, IntroChain and the search results on Network. Decorative.
 */
export function Thread({ across, seed, on = true, draws = false, delay = 0, dotted = false, style }: ThreadProps) {
  const { colors, motion, stroke } = useTheme();
  const reduced = useReducedMotion();
  const { d, length } = useMemo(() => threadThrough([[0, THREAD_SWAY], [across, THREAD_SWAY]], seed)[0], [across, seed]);
  const drawn = useSharedValue(on && (!draws || reduced) ? 1 : 0);
  useEffect(() => {
    if (!on || drawn.get() === 1) return;
    drawn.set(reduced ? 1 : withDelay(delay, withTiming(1, { duration: motion.durations.progress, easing: motion.easings.standard })));
  }, [on, reduced, delay, drawn, motion]);
  // A dash as long as the line, pulled in from its end. The line stays hidden until it starts, or its round cap would show.
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - drawn.get()),
    opacity: drawn.get() > 0 ? 1 : 0,
  }));
  return (
    <Svg
      width={across}
      height={THREAD_SWAY * 2}
      viewBox={`0 0 ${across} ${THREAD_SWAY * 2}`}
      style={[{ position: 'absolute' }, style]}
      {...decorativeSvg}
    >
      {dotted ? <Path d={d} fill="none" stroke={colors.onSurface} strokeWidth={DOTTED.width} strokeDasharray={DOTTED.dash} /> : null}
      <AnimatedPath
        d={d}
        fill="none"
        stroke={colors.accent}
        strokeWidth={stroke.selected}
        strokeLinecap="round"
        strokeDasharray={[length, length]}
        animatedProps={animatedProps}
      />
    </Svg>
  );
}

/** .mf-chain__link: a 1.5px dashed `on-surface` line. */
const DOTTED = { width: 1.5, dash: '4.5 3' } as const;
