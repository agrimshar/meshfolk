import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import { AT_ONCE, isTied, looseThread, placeAt, type Glide } from './arrival';
import { liveHeart, threadPoints, threadsPath, openCurve, type BloomMotion } from './geometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);

type LiveProps = {
  motion: BloomMotion;
  live: SharedValue<number[]>;
  rest: number[];
  /** ms since the newcomers of `motion.glide` began to come. */
  scene: SharedValue<number>;
};

/** Quiet, so the faces and the introductions stand in front of it; more so on a full map. */
const PAINT = { few: { width: 1.25, opacity: 0.6 }, many: { width: 1, opacity: 0.45 } } as const;
const FEW = 5;

/** The thread from You to each person, one path rebuilt on the UI thread while something moves. */
export function Threads({ motion, live, rest, scene, width, height }: LiveProps & { width: number; height: number }) {
  const { colors } = useTheme();
  const { glide } = motion;
  // First frame, drawn in JS so the threads are there before any worklet runs.
  const first = useMemo(() => threadsPath(motion, rest, (p) => (isTied(glide, p, 0) ? 1 : 0)), [motion, rest, glide]);
  const size = rest.length;
  const props = useAnimatedProps(() => {
    const l = live.get();
    const now = scene.get();
    return { d: threadsPath(motion, l.length === size ? l : rest, (p) => (isTied(glide, p, now) ? 1 : 0)) || 'M0,0' };
  });
  const paint = motion.petals.length > FEW ? PAINT.many : PAINT.few;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...decorativeSvg}>
      <AnimatedPath
        d={first || 'M0,0'}
        animatedProps={props}
        fill="none"
        stroke={colors.controlOutline}
        strokeWidth={paint.width}
        strokeOpacity={paint.opacity}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * A place that waits for somebody: a dashed circle at the end of a loose thread in accent.
 * - On a map with nobody (`glide` undefined): it hangs there. Its thread draws itself when the map
 *   first shows, not with Reduce Motion (`still`).
 * - For a newcomer: the thread runs to it, and once their face stands there both go.
 */
export function EmptyPlace({
  motion,
  live,
  rest,
  scene,
  index,
  width,
  height,
  still,
}: LiveProps & { index: number; width: number; height: number; still: boolean }) {
  const theme = useTheme();
  const { colors, stroke, motion: moves } = theme;
  const { glide } = motion;
  const order = glide ? glide.landing[index] : 0;
  const hung = useSharedValue(glide || still ? 1 : 0);
  useEffect(() => {
    const { durations, easings } = moves;
    hung.set(withDelay(durations.standard, withTiming(1, { duration: durations.threadDraw, easing: easings.standard })));
  }, [hung, moves]);

  const size = rest.length;
  const thread = useAnimatedProps(() => {
    const l = live.get();
    const loose = glide ? looseThread(glide, order, scene.get()) : { part: hung.get(), ink: 1 };
    return { d: openCurve(threadPoints(motion, index, l.length === size ? l : rest, loose.part)) || 'M0,0', strokeOpacity: loose.ink };
  });
  const place = useAnimatedStyle(() => {
    const now = live.get();
    const l = now.length === size ? now : rest;
    const [cx, cy] = liveHeart(motion, l);
    return {
      opacity: glide ? placeAt(glide, order, scene.get()) : 1,
      transform: [{ translateX: cx + l[index * 2] - motion.ring }, { translateY: cy + l[index * 2 + 1] - motion.lift - motion.ring }],
    };
  });
  return (
    <>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...decorativeSvg}>
        <AnimatedPath d="M0,0" animatedProps={thread} fill="none" stroke={colors.accent} strokeWidth={stroke.control} strokeLinecap="round" />
      </Svg>
      <Animated.View style={[styles.place, place]}>
        <View
          style={{
            width: motion.ring * 2,
            height: motion.ring * 2,
            borderRadius: theme.radius.pill,
            borderWidth: stroke.control,
            borderStyle: 'dashed',
            borderColor: colors.controlOutline,
            backgroundColor: colors.surface,
          }}
        />
      </Animated.View>
    </>
  );
}

/** Which places wait: the first person's, or those of the newcomers who land one after the other. */
export const placesOf = (motion: BloomMotion, nobody: boolean): number[] => {
  const { glide } = motion;
  if (nobody) return [0];
  if (!glide || glide.still) return [];
  return glide.landing.flatMap((order: Glide['landing'][number], i) => (order >= 0 && order < AT_ONCE ? [i] : []));
};

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, top: 0 },
});
