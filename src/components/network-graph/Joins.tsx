import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import { joinPath, joinSpecs, type BloomMotion, type JoinSpec } from './geometry';
import type { NetworkJoin } from './types';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * The threads between people I introduced to each other, in ink, behind the faces. Each follows its
 * two faces on the UI thread. A `fresh` one draws itself from the first face to the second, once the
 * bloom stands, then says so (`onDrawn`); with Reduce Motion it is simply there.
 */
export function Joins({
  motion,
  joins,
  live,
  rest,
  width,
  height,
  reduceMotion,
  onDrawn,
}: {
  motion: BloomMotion;
  joins: readonly NetworkJoin[];
  live: SharedValue<number[]>;
  rest: number[];
  width: number;
  height: number;
  reduceMotion: boolean;
  onDrawn: (join: NetworkJoin) => void;
}) {
  const drawn = useMemo(
    () => joins.flatMap((join) => joinSpecs(motion.petals, [join]).map((spec) => ({ join, spec }))),
    [joins, motion.petals],
  );
  if (drawn.length === 0) return null;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...decorativeSvg}>
      {drawn.map(({ join, spec }) => (
        <Thread
          key={`${join.a} ${join.b}`}
          motion={motion}
          spec={spec}
          live={live}
          rest={rest}
          draws={join.fresh === true && !reduceMotion}
          onDrawn={join.fresh ? () => onDrawn(join) : undefined}
        />
      ))}
    </Svg>
  );
}

function Thread({
  motion,
  spec,
  live,
  rest,
  draws,
  onDrawn,
}: {
  motion: BloomMotion;
  spec: JoinSpec;
  live: SharedValue<number[]>;
  rest: number[];
  draws: boolean;
  onDrawn?: () => void;
}) {
  const theme = useTheme();
  const part = useSharedValue(draws ? 0 : 1);
  // Only what the thread was when it came: once it is seen it is no longer fresh, and stays as it is.
  useEffect(() => {
    if (!onDrawn) return;
    if (!draws) {
      onDrawn();
      return;
    }
    const { durations, easings } = theme.motion;
    part.set(
      withDelay(
        durations.standard,
        withTiming(1, { duration: durations.threadDraw, easing: easings.standard }, (finished) => {
          if (finished) scheduleOnRN(onDrawn);
        }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const size = rest.length;
  const first = useMemo(() => joinPath(motion, spec, rest, draws ? 0.001 : 1), [motion, spec, rest, draws]);
  const animatedProps = useAnimatedProps(() => {
    const l = live.get();
    return { d: joinPath(motion, spec, l.length === size ? l : rest, part.get()) || 'M0,0' };
  });
  return (
    <AnimatedPath
      d={first}
      animatedProps={animatedProps}
      fill="none"
      stroke={theme.colors.accent}
      strokeWidth={theme.stroke.control}
      strokeLinecap="round"
    />
  );
}
