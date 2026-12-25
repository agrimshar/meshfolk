import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Avatar, avatarSizes, CoveredFace, Text } from '@/components';
import { decorativeSvg } from '@/components/decorative';
import { useFontScale, useReducedMotion, useTheme } from '@/theme';

import { facesTop, SCENE, scenePath, sceneSize, sceneThread, sceneTimes, type SceneThread } from './scene';

const AnimatedPath = Animated.createAnimatedComponent(Path);
/** As the dotted thread of a Timeline: round dots, a little apart. */
const DOTS = [0.5, 6];

export type SceneFace = { face: number; name: string };

export type IntroducedFacesProps = {
  /** The two who are joined, left and right, with their names under them. */
  first: SceneFace;
  second: SceneFace;
  /** Whoever introduced them: a smaller face over the middle. The words beside the picture name them. */
  by: number;
  /** The same one always draws the same thread (the id of the chat). */
  seed: string;
  /** The second face was hidden from me until now: its paper flap opens as the line arrives. */
  covered?: boolean;
  /**
   * The moment itself: a dotted thread runs from the first through the hands of the one above to the
   * second, who then lets go, and it is pulled into one line. Without it the finished picture.
   */
  ties?: boolean;
  /** The line has touched the second face; with Reduce Motion, as soon as the picture is there. Once. */
  onTied?: () => void;
};

/**
 * The third signature, the yes: two people joined by the one who knows both. Its times are in
 * scene.ts. With Reduce Motion the finished picture is simply there.
 *
 * Decorative: the words under it say all of it.
 */
export function IntroducedFaces({ first, second, by, seed, covered = false, ties = false, onTied }: IntroducedFacesProps) {
  const { layout, motion, space } = useTheme();
  const reduced = useReducedMotion();
  const largeText = useFontScale() >= layout.largeText;
  const thread = useMemo(() => sceneThread(seed), [seed]);
  // What the person has asked for when it starts holds until it ends.
  const [plays] = useState(ties && !reduced);
  const times = sceneTimes(motion.durations);
  const dots = useSharedValue(plays ? 0 : 1);
  const pull = useSharedValue(plays ? 0 : 1);
  const tied = useRef(onTied);
  useEffect(() => {
    tied.current = onTied;
  }, [onTied]);

  useEffect(() => {
    if (!ties) return undefined;
    const { durations, easings } = motion;
    if (plays) {
      dots.set(withDelay(times.dots, withTiming(1, { duration: durations.progress, easing: easings.standard })));
      pull.set(withDelay(times.pull, withTiming(1, { duration: durations.threadDraw, easing: easings.emphasized })));
    }
    const timer = setTimeout(() => tied.current?.(), plays ? times.touches : durations.reduced);
    return () => clearTimeout(timer);
    // It plays once, from its first frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: SCENE.lift * (1 - pull.get()) }] }));

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: sceneSize.width }}>
      <Svg width={sceneSize.width} height={sceneSize.height} style={StyleSheet.absoluteFill} {...decorativeSvg}>
        {plays ? <Thread thread={thread} pull={pull} part={dots} dotted /> : null}
        <Thread thread={thread} pull={pull} part={pull} />
      </Svg>
      <View style={{ height: facesTop, alignItems: 'center' }}>
        <Animated.View style={lifted}>
          <Avatar face={by} size="md" />
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', gap: SCENE.gap }}>
        {[first, second].map((person, i) => (
          <View key={i} style={{ width: avatarSizes.lg, alignItems: 'center' }}>
            {covered && i === 1 ? <CoveredFace face={person.face} openDelay={times.touches} /> : <Avatar face={person.face} size="lg" />}
            {/* At large text a name would break in its middle here; the title says it. */}
            {largeText ? null : (
              <View style={{ width: avatarSizes.lg + SCENE.gap / 2, marginTop: space[1] }}>
                <Text variant="label" align="center" numberOfLines={2}>
                  {person.name}
                </Text>
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function Thread({ thread, pull, part, dotted = false }: { thread: SceneThread; pull: SharedValue<number>; part: SharedValue<number>; dotted?: boolean }) {
  const { colors, stroke } = useTheme();
  const animatedProps = useAnimatedProps(() => {
    const d = scenePath(thread, pull.get(), part.get());
    // A path needs one point; round ends would show it as a dot.
    return { d: d || 'M0,0', opacity: d ? 1 : 0 };
  });
  return (
    <AnimatedPath
      animatedProps={animatedProps}
      fill="none"
      stroke={colors.accent}
      strokeWidth={stroke.selected}
      strokeLinecap="round"
      strokeDasharray={dotted ? DOTS : undefined}
    />
  );
}
