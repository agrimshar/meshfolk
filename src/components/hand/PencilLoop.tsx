import { useEffect, useMemo } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { moveTiming, useReducedMotion, useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import { pencilLoop } from './geometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * A pencil loop round the picked day or time, as on a wall calendar: 2px `accent` over a
 * `primaryContainer` wash. Fills nothing: give it a size and put it behind the words, centred.
 * `draw`: it draws itself in (240ms; with Reduce Motion it fades in). Decorative: the control
 * says that it is picked.
 */
export function PencilLoop({ width, height, seed, draw = false }: { width: number; height: number; seed: string; draw?: boolean }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { d, length } = useMemo(() => pencilLoop(width, height, seed), [width, height, seed]);
  const drawn = useSharedValue(draw ? 0 : 1);
  useEffect(() => {
    drawn.set(withTiming(1, moveTiming('standard', reduced)));
  }, [drawn, reduced]);
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: reduced ? 0 : length * (1 - drawn.get()),
    opacity: reduced ? drawn.get() : Math.min(1, drawn.get() * 6),
  }));
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} {...decorativeSvg}>
      <AnimatedPath
        d={d}
        fill={theme.colors.primaryContainer}
        stroke={theme.colors.accent}
        strokeWidth={theme.stroke.selected}
        strokeLinecap="round"
        strokeDasharray={[length, length]}
        animatedProps={animatedProps}
      />
    </Svg>
  );
}
