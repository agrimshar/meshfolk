import { useEffect, useMemo } from 'react';
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useReducedMotion, useTheme } from '@/theme';

import { Avatar, avatarSizes } from './Avatar';
import { decorativeSvg } from './decorative';
import { tie, type Stroke } from './hand/geometry';
import { Text } from './Text';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Two people get connected: the app's one celebration. Two real faces, a thread that leaves both at
 * once, one knot where they meet and three ink ticks over it. Nothing else moves.
 *
 * `people` stand in the order they are given. Both phones give the same order and the same `seed`
 * (tieOf in src/features/meet/model.ts), so two people who hold their phones side by side see one
 * picture, with a knot of their own; only "You" stands under another face. `them` says which one is
 * the other person: that face comes in from its side, mine is there already.
 *
 * - 'lg': faces 96, 88 between them (280 wide). 'sm': faces 64, on the card over the camera, and by
 *   itself in a window under 620px high or under `layout.compactWidth` wide.
 * - After `delay` the other face slides in, the thread draws, the knot closes and tugs both faces.
 *   `onKnot`, once, at that moment: the haptic and the chime belong there and nowhere earlier. About
 *   a second in all.
 * - `still`, or Reduce Motion: the finished picture at once. With Reduce Motion `onKnot` comes with
 *   it; `still` is for a knot that was tied before, and tells nothing.
 * - First names under the faces in <Text variant="label">; a long one wraps under its own face.
 *
 * Decorative: the title beside it says who.
 */
export type TieSceneProps = {
  people: readonly [TiePerson, TiePerson];
  them: 0 | 1;
  seed: string;
  /** @default 'lg' */
  size?: 'lg' | 'sm';
  /** ms before the first move, for a card that opens first. @default 0 */
  delay?: number;
  /** @default false */
  still?: boolean;
  onKnot?: () => void;
  /** Layout only. */
  style?: StyleProp<ViewStyle>;
};

export type TiePerson = { face: number; name: string };

/** The picture is drawn once, at this size, and scaled. */
const FACE = avatarSizes.xl;
const GAP = 88;
const ACROSS = FACE + GAP;
/** Room over and under the line between the faces' middles: the ticks, the knot, the hanging thread. */
const OVER = 60;
const UNDER = 24;
/** A window lower than this shows the small one, so that the words and the button fit under it. */
const LOW = 620;
/** By this part of the pen's way the two threads have met; the loop is the rest. One speed for both, up to the moment the knot closes. */
const MEETS = 0.45;
/** The other face comes from this far away, and the knot pulls each face this far. */
const ENTERS = 24;
const TUG = 5;

export function TieScene({ people, them, seed, size = 'lg', delay = 0, still = false, onKnot, style }: TieSceneProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const window = useWindowDimensions();
  const face = size === 'sm' || window.height < LOW || window.width < theme.layout.compactWidth ? avatarSizes.chain : FACE;
  const scale = face / FACE;
  const knot = useMemo(() => tie(ACROSS, seed), [seed]);

  const done = still || reduced ? 1 : 0;
  const arrived = useSharedValue(done);
  const pen = useSharedValue(done);
  const ticks = useSharedValue(done);
  const pull = useSharedValue(0);

  useEffect(() => {
    if (still) return;
    if (reduced) {
      onKnot?.();
      return;
    }
    const { durations, easings, springs } = theme.motion;
    const knotted = () => onKnot?.();
    arrived.set(withDelay(delay, withSpring(1, springs.highfiveDrop)));
    pen.set(
      withDelay(
        delay + durations.standard,
        withTiming(1, { duration: durations.tie, easing: easings.linear }, (finished) => {
          if (!finished) return;
          pull.set(withSequence(withTiming(1, { duration: durations.reduced, easing: easings.standard }), withSpring(0, springs.highfiveDrop)));
          ticks.set(withTiming(1, { duration: durations.standard, easing: easings.standard }));
          scheduleOnRN(knotted);
        }),
      ),
    );
    // Once, when it appears: it is a moment, not a state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const line = { color: theme.colors.accent, width: theme.stroke.selected / scale };

  return (
    <View
      aria-hidden
      testID="tie-scene"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ alignSelf: 'center', flexDirection: 'row', gap: GAP * scale }, style]}
    >
      <Svg
        width={ACROSS * scale}
        height={(OVER + UNDER) * scale}
        viewBox={`0 ${-OVER} ${ACROSS} ${OVER + UNDER}`}
        style={{ position: 'absolute', left: face / 2, top: face / 2 - OVER * scale }}
        {...decorativeSvg}
      >
        <Drawn stroke={knot.left} pen={pen} to={MEETS} {...line} />
        <Drawn stroke={knot.right} pen={pen} to={MEETS} {...line} />
        <Drawn stroke={knot.loop} pen={pen} from={MEETS} {...line} />
        {knot.ticks.map((tick, i) => (
          <Drawn key={i} stroke={tick} pen={ticks} width={line.width} color={theme.colors.onSurface} />
        ))}
      </Svg>
      {people.map((person, i) => (
        <Person key={i} person={person} size={face === FACE ? 'xl' : 'chain'} room={GAP * scale} side={i === 0 ? -1 : 1} arrived={i === them ? arrived : null} pull={pull} />
      ))}
    </View>
  );
}

/** One line of the picture, drawn while the pen goes `from` one part of its way `to` another. */
function Drawn({ stroke, pen, from = 0, to = 1, color, width }: { stroke: Stroke; pen: SharedValue<number>; from?: number; to?: number; color: string; width: number }) {
  const { d, length } = stroke;
  // A dash as long as the line, pulled in from its end. Hidden until it starts, or its round cap would show.
  const animatedProps = useAnimatedProps(() => {
    const drawn = Math.min(1, Math.max(0, (pen.get() - from) / (to - from)));
    return { strokeDashoffset: length * (1 - drawn), opacity: drawn > 0 ? 1 : 0 };
  });
  return <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={[length, length]} animatedProps={animatedProps} />;
}

function Person({
  person,
  size,
  room,
  side,
  arrived,
  pull,
}: {
  person: TiePerson;
  size: 'xl' | 'chain';
  room: number;
  side: -1 | 1;
  /** null: was here all along. */
  arrived: SharedValue<number> | null;
  pull: SharedValue<number>;
}) {
  const theme = useTheme();
  const face = avatarSizes[size];
  const style = useAnimatedStyle(() => {
    const here = arrived ? arrived.get() : 1;
    return { opacity: Math.min(1, here * 1.6), transform: [{ translateX: side * (ENTERS * (1 - here) - TUG * pull.get()) }] };
  });
  return (
    <Animated.View style={[{ width: face, alignItems: 'center' }, style]}>
      <Avatar face={person.face} size={size} />
      {/* Wider than the face, so most names keep one line; the gap leaves room for both. */}
      <View style={{ width: face + room / 2, marginTop: theme.space[1.5] }}>
        <Text variant="label" align="center" numberOfLines={2}>
          {person.name}
        </Text>
      </View>
    </Animated.View>
  );
}
