import { useEffect, useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useReducedMotion, useTheme } from '@/theme';

import { Avatar, avatarSizes } from './Avatar';
import { CoveredFace } from './CoveredFace';
import { decorativeSvg } from './decorative';
import { threadThrough } from './hand/geometry';
import { Text } from './Text';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Two people joined by the hand-drawn thread of the Network drawing: an introduction. The
 * target's card (Sam and the person he brings), the moment an introduction opens, and a list of
 * introductions made.
 *
 * A row: a face, a gap, a face, with the thread (`accent`) running from one to the other behind
 * both. `names` puts each first name under its face, centred, in <Text variant="label">; a long
 * one wraps under its own face and never pushes the faces apart.
 * - size 'lg' (default): faces 72, gap 72. 'md': faces 48, gap 40.
 * - `draw`: the thread draws itself once, from the first face to the second, after `drawDelay`
 *   ms. Only for the moment it happens. With Reduce Motion it is simply there.
 * - `face: null`: somebody who may not be seen yet, under a paper flap (CoveredFace). `uncover`:
 *   the second face was covered until now; its flap lifts as the thread arrives (with `draw`). Leave
 *   flapRise(size) over the row.
 * - `seed`: the same one always draws the same thread (the id of the introduction).
 *
 * Decorative by default: the words beside it name both people.
 */
export type JoinedFacesProps = {
  first: { face: number | null; name: string };
  second: { face: number | null; name: string };
  seed: string;
  /** @default 'lg' */
  size?: 'lg' | 'md';
  /** First names under the faces. @default false */
  names?: boolean;
  /** @default false */
  draw?: boolean;
  /** @default 0 */
  drawDelay?: number;
  /** @default false */
  uncover?: boolean;
  /** Layout only. */
  style?: StyleProp<ViewStyle>;
};

const GAP = { lg: 72, md: 40 } as const;
/** Room above and below the line for its swing and its round ends. */
const SWAY = 12;
/** The thread eases out: by this part of its time it has reached the second face. */
const ARRIVES = 0.7;

export function JoinedFaces({ first, second, seed, size = 'lg', names = false, draw = false, drawDelay = 0, uncover = false, style }: JoinedFacesProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const face = avatarSizes[size];
  const across = face + GAP[size];
  const { d, length } = useMemo(
    () => threadThrough([[0, SWAY], [across, SWAY]], seed)[0],
    [across, seed],
  );
  const animate = draw && !reduced;
  const drawn = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (animate) drawn.set(withDelay(drawDelay, withTiming(1, { duration: theme.motion.durations.progress, easing: theme.motion.easings.standard })));
  }, [animate, drawDelay, drawn, theme.motion]);
  // A dash as long as the line, pulled in from its end. The line stays hidden until it starts, or its round cap would show.
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - drawn.get()),
    opacity: drawn.get() > 0 ? 1 : 0,
  }));

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ flexDirection: 'row' }, style]}>
      <Svg
        width={across}
        height={SWAY * 2}
        viewBox={`0 0 ${across} ${SWAY * 2}`}
        style={{ position: 'absolute', left: face / 2, top: face / 2 - SWAY }}
        {...decorativeSvg}
      >
        <AnimatedPath
          d={d}
          fill="none"
          stroke={theme.colors.accent}
          strokeWidth={theme.stroke.selected}
          strokeLinecap="round"
          strokeDasharray={[length, length]}
          animatedProps={animatedProps}
        />
      </Svg>
      {[first, second].map((person, i) => (
        <View key={i} style={{ width: face, alignItems: 'center', marginLeft: i === 0 ? 0 : GAP[size] }}>
          {person.face === null ? (
            <CoveredFace size={size} />
          ) : uncover && i === 1 ? (
            <CoveredFace size={size} face={person.face} openDelay={draw ? drawDelay + ARRIVES * theme.motion.durations.progress : drawDelay} />
          ) : (
            <Avatar face={person.face} size={size} />
          )}
          {names ? (
            // Wider than the face, so most names keep one line; the gap leaves room for both.
            <View style={{ width: face + GAP[size] / 2, marginTop: theme.space[1] }}>
              <Text variant="label" align="center" numberOfLines={2}>
                {person.name}
              </Text>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}
