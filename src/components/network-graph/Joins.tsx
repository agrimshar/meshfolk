import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import { focusRing } from '../Button';
import { joinMiddle, joinPath, joinSpecs, type BloomLayout, type BloomMotion, type JoinSpec } from './geometry';
import type { NetworkJoin } from './types';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export type DrawnJoin = { join: NetworkJoin; spec: JoinSpec };

/** The introductions that show: both people have a place on the map. */
export const drawnJoins = (layout: BloomLayout, joins: readonly NetworkJoin[]): DrawnJoin[] =>
  joins.flatMap((join) => joinSpecs(layout, [join]).map((spec) => ({ join, spec })));

/**
 * The threads between people I introduced to each other: accent, the strongest lines of the map,
 * behind the faces. Each follows its two faces on the UI thread and goes round everybody else's. A
 * `fresh` one draws itself from the first face to the second, once the map stands and its other parts
 * are there (`durations.threadWait`); as it arrives there is a light haptic, and `onDrawn`. With
 * Reduce Motion it is simply there.
 */
export function Joins({
  motion,
  drawn,
  live,
  rest,
  width,
  height,
  reduceMotion,
  onDrawn,
}: {
  motion: BloomMotion;
  drawn: readonly DrawnJoin[];
  live: SharedValue<number[]>;
  rest: number[];
  width: number;
  height: number;
  reduceMotion: boolean;
  onDrawn: (join: NetworkJoin) => void;
}) {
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
    const arrived = () => {
      haptics.light();
      onDrawn();
    };
    if (!draws) {
      arrived();
      return;
    }
    const { durations, easings } = theme.motion;
    part.set(
      withDelay(
        durations.threadWait,
        withTiming(1, { duration: durations.threadDraw, easing: easings.standard }, (finished) => {
          if (finished) scheduleOnRN(arrived);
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
      strokeWidth={theme.stroke.selected}
      strokeLinecap="round"
    />
  );
}

/** What there is to press on such a thread: a target on its middle, away from the faces. It says who was introduced. */
export function JoinTargets({ layout, drawn, onPress }: { layout: BloomLayout; drawn: readonly DrawnJoin[]; onPress: (join: NetworkJoin) => void }) {
  const theme = useTheme();
  const size = theme.layout.minTouch;
  const places = useMemo(() => drawn.map(({ join, spec }) => ({ join, at: joinMiddle(layout, spec) })), [layout, drawn]);
  return places.map(({ join, at }) => (
    <Pressable
      key={`${join.a} ${join.b}`}
      onPress={() => onPress(join)}
      accessibilityRole="button"
      accessibilityLabel={join.label}
      style={(state) => [
        styles.target,
        { left: at.x - size / 2, top: at.y - size / 2, width: size, height: size, borderRadius: theme.radius.pill },
        focusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    />
  ));
}

const styles = StyleSheet.create({
  // Under the faces (2): a face that is pulled over it takes the touch.
  target: { position: 'absolute', zIndex: 1 },
});
