import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  makeMutable,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useIsFocused } from 'expo-router';

import { useReducedMotion } from '@/lib/accessibility';
import { haptics } from '@/lib/haptics';
import { useTheme, type ColorToken, type Theme } from '@/theme';

import { avatarSizes } from './Avatar';
import { decorativeSvg } from './decorative';
import { endsAt, glideBetween, glidedAt, landedAt, landsAt, PLACE, type ArrivalTimes, type Glide } from './network-graph/arrival';
import { registerDevTarget } from './network-graph/dev';
import { firstThatFits, livePetals, MAX_PETALS, MOTION, type BlobSpec, type BloomLayout, type BloomMotion } from './network-graph/geometry';
import { useIdle } from './network-graph/idle';
import { drawnJoins, Joins, JoinTargets } from './network-graph/Joins';
import { MeNode, PetalNode } from './network-graph/nodes';
import type { Pull } from './network-graph/pull';
import { nodeSizes, placeSizes, type NodeSize } from './network-graph/sizes';
import { EmptyPlace, placesOf, Threads } from './network-graph/Threads';
import type { NetworkJoin, NetworkPerson, ViewRef } from './network-graph/types';
import { useLineHeight } from './useLineHeight';

export type { NetworkJoin, NetworkPerson, ViewRef } from './network-graph/types';

/**
 * The map of my people on the Network tab: You at the heart, and a hand-drawn thread to each of the
 * eight closest. Fills its parent and is drawn first, behind the search bar.
 *
 * - A place for each person. The direction comes from their id, so the same people always get the
 *   same picture, whatever the order they come in; a newcomer moves the others by less than a slot.
 *   Everybody stays inside the band that `insets` leaves, apart and clear of You.
 * - With nobody: You, and one loose thread to an empty place, where the first person will stand.
 * - Sizes (network-graph/sizes.ts): the first in which everybody fits. One to three people get a
 *   64px face and, under the name, what they can help with (`helps`); more get 48px and the name;
 *   under 360px of width, or where that does not fit, 44px and a name one step down. Where even that
 *   is too much (a short phone at large text), fewer of them. Every face is a press target of 48px
 *   or more.
 * - A tap opens the person (`onPressPerson`), and on You Your profile (`onPressMe`). A drag pulls
 *   the face along on its thread, or the heart with every thread, and it springs home.
 * - `arriving`: of `people`, those who come only now. Everybody else makes room, a thread runs from
 *   You to the empty place, and the face lands there with one light haptic (network-graph/arrival.ts).
 *   Three at most, one after the other; the rest appear. Then `onArrived`, once, with those who have
 *   a place: at once and with nobody, when none of them is among the closest. With Reduce Motion they
 *   fade in where they stand. A size that changes meanwhile puts everybody in place.
 * - The ring that turns round You says it is a way in (network-graph/GlowRing.tsx).
 * - `joins`: a thread in accent between two people I introduced to each other, when both have a
 *   place. It goes round everybody else's face. A `fresh` one draws itself, then calls `onJoinDrawn`.
 *   `onPressJoin`: pressing the middle of one, whose accessibility label is its `label`.
 * - It moves by itself for a few seconds, comes to rest, and starts again on a touch, when somebody
 *   comes, and on return to the tab (network-graph/idle.ts). Not with Reduce Motion, while `paused`,
 *   or while the tab is not in front. While another screen covers it, it keeps its size, so everybody
 *   stands where they stood. Web: a pull never scrolls the page.
 * - Screen readers: the drawing is one image with a sentence, then You, then each person as a button,
 *   then the introductions. Never a friend of a friend, never a count. The full list is the People
 *   screen.
 *
 * Drawing (network-graph/geometry.ts, with tests): soft shapes that morph by a transform, and
 * threads that a worklet rebuilds from the clocks and the pulls, only while one of them changes.
 */
export type NetworkGraphProps = {
  myFace: number;
  /** Everyone you met, closest first (latest chat or meeting). */
  people: NetworkPerson[];
  onPressPerson: (id: string) => void;
  /** A tap on your own face at the heart, ring included (fixes handoff F9): Network opens Your profile (the way to its settings). */
  onPressMe: () => void;
  /** Stop the idle motion (Network: while the search panel covers the bloom). Pulling still works. @default false */
  paused?: boolean;
  /** Px at the top and bottom of the parent that the screen draws over: nobody stands there. */
  insets: { top: number; bottom: number };
  /** Ids of `people` who take their place now, in the order they land. */
  arriving?: readonly string[];
  onArrived?: (ids: readonly string[]) => void;
  joins?: readonly NetworkJoin[];
  onJoinDrawn?: (join: NetworkJoin) => void;
  onPressJoin?: (join: NetworkJoin) => void;
  /** The outer view of your face at rest, for measureInWindow (the guided tour). */
  meRef?: Ref<ViewRef>;
};

const ART_LABEL = 'Your network: you in the middle, and the people you met around you.';
const ART_LABEL_NOBODY = 'Your network: you, and an empty place for the first person you meet.';
const NO_JOINS: readonly NetworkJoin[] = [];
const NO_IDS: readonly string[] = [];
/** Stands for the first person, on a map with nobody. */
const NOBODY: NetworkPerson[] = [{ id: PLACE, firstName: '', face: 0 }];

const BLOB_PAINT: Record<BlobSpec['kind'], { color: ColorToken; opacity: number }> = {
  pine: { color: 'secondaryContainer', opacity: 0.7 },
  fog: { color: 'primaryContainer', opacity: 0.8 },
  slate: { color: 'tintFog', opacity: 0.32 },
};

type Fit = { layout: BloomLayout; node: NodeSize };

export function NetworkGraph({
  myFace,
  people,
  onPressPerson,
  onPressMe,
  paused = false,
  insets,
  arriving = NO_IDS,
  onArrived,
  joins = NO_JOINS,
  onJoinDrawn,
  onPressJoin,
  meRef,
}: NetworkGraphProps): ReactNode {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const width = Math.round(e.nativeEvent.layout.width);
    const height = Math.round(e.nativeEvent.layout.height);
    // A screen that is covered reports 0 by 0 on the web. Everybody keeps their place meanwhile.
    if (width === 0 || height === 0) return;
    setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
  }, []);

  const fitFor = useFit(size, insets);
  const fit = useMemo(() => fitFor(people), [fitFor, people]);
  const layout = fit?.layout ?? null;
  const nobody = people.length === 0;

  // Who comes, and the map as it was before them. It stays after they have landed, and then says
  // what is so anyway: everybody is in their place.
  const [last, setLast] = useState(fit);
  const [comers, setComers] = useState<{ ids: readonly string[]; before: Fit | null } | null>(null);
  const comes = arriving.join(' ');
  if (fit !== last) {
    setLast(fit);
    if (fit && comes !== '' && comes !== comers?.ids.join(' ')) setComers({ ids: arriving, before: last });
  }

  const times = useArrivalTimes(theme);
  const motion = useMemo<BloomMotion | null>(() => {
    if (!fit) return null;
    const { cx, cy, petals, lift, ring } = fit.layout;
    const here = { cx, cy, petals, lift, ring };
    if (!comers || !petals.some((p) => comers.ids.includes(p.id))) return here;
    // Not from a window of another size, and not from before the map first stood: from the same map without them.
    const sameSize = comers.before && comers.before.layout.width === fit.layout.width && comers.before.layout.height === fit.layout.height;
    const others = people.filter((p) => !comers.ids.includes(p.id));
    const before = sameSize ? comers.before : others.length > 0 ? fitFor(others) : null;
    return { ...here, glide: glideBetween(before, fit, comers.ids, times, reduceMotion) };
  }, [fit, comers, people, fitFor, times, reduceMotion]);
  const { glide } = motion ?? {};

  // The clock of an arrival, ms. It counts only for the people it was started for, so the first frame
  // with them on it already shows the start.
  const sceneClock = useSharedValue(0);
  const sceneOf = useSharedValue('');
  const scene = useDerivedValue(() => (glide && sceneOf.get() === glide.key ? sceneClock.get() : 0));

  // One pull per person, made once (hooks cannot be called in a loop).
  const pulls = useMemo<Pull[]>(
    () => Array.from({ length: MAX_PETALS }, () => ({ x: makeMutable(0), y: makeMutable(0) })),
    [],
  );
  // Your own pull: the heart.
  const mePull = useMemo<Pull>(() => ({ x: makeMutable(0), y: makeMutable(0) }), []);

  const idle = useIdle(focused && !paused && !reduceMotion && motion !== null);
  const { wake } = idle;

  const live = useDerivedValue(() => {
    if (!motion) return [];
    const pull: number[] = [];
    for (let i = 0; i < motion.petals.length; i++) pull.push(pulls[i].x.get(), pulls[i].y.get());
    return livePetals(motion, idle.seconds.get(), pull, mePull.x.get(), mePull.y.get(), glidedAt(glide, scene.get()));
  });
  // The pose at rest, for the frame where the people changed but `live` has not caught up.
  const rest = useMemo(() => (motion ? livePetals(motion, 0, [], 0, 0, motion.glide ? 0 : 1) : []), [motion]);

  // Development builds: let the gallery pull a face where no finger can (network-graph/dev.ts).
  useEffect(() => {
    if (!__DEV__ || !motion) return undefined;
    return registerDevTarget({ pulls, petals: motion.petals, reduceMotion });
  }, [pulls, motion, reduceMotion]);

  // The latest callbacks, for gestures made once and for the end of an arrival.
  const calls = useRef({ onPressPerson, onPressMe, onArrived });
  useLayoutEffect(() => {
    calls.current = { onPressPerson, onPressMe, onArrived };
  });
  const press = useCallback((id: string) => calls.current.onPressPerson(id), []);
  const pressMe = useCallback(() => calls.current.onPressMe(), []);

  // None of them is among the closest: there is nothing to wait for.
  const noPlace = comes !== '' && motion !== null && glide?.key !== comes;
  useEffect(() => {
    if (noPlace) calls.current.onArrived?.([]);
  }, [noPlace, comes]);

  const landed = useRef('');
  const glideKey = glide?.key;
  const glideNow = useRef(glide);
  useLayoutEffect(() => {
    glideNow.current = glide;
  });
  useEffect(() => {
    const now = glideNow.current;
    if (!glideKey || !now) return;
    const end = endsAt(now);
    sceneOf.set(glideKey);
    // Covered while they came: it starts again. Covered after they came: they are there.
    if (landed.current === glideKey) {
      sceneClock.set(end);
      return;
    }
    wake();
    const until = (ms: number, from: number, then?: () => void) =>
      withTiming(ms, { duration: ms - from, easing: theme.motion.easings.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
        'worklet';
        if (finished && then) scheduleOnRN(then);
      });
    const first = landsAt(now, 0);
    const all = landedAt(now);
    const arrived = () => {
      landed.current = glideKey;
      calls.current.onArrived?.(now.landing.flatMap((order, i) => (order < 0 ? [] : [now.ids[i]])));
    };
    sceneClock.set(0);
    sceneClock.set(withSequence(until(first, 0, haptics.light), until(all, first, arrived), until(end, all)));
  }, [glideKey, sceneClock, sceneOf, wake, theme.motion]);

  const drawn = useMemo(() => (layout ? drawnJoins(layout, joins) : []), [layout, joins]);

  return (
    <View style={[StyleSheet.absoluteFill, webNoPageGesture]} onLayout={onLayout} {...onTouch(wake)}>
      {fit && layout && motion ? (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={nobody ? ART_LABEL_NOBODY : ART_LABEL}
            style={[StyleSheet.absoluteFill, styles.noTouch]}
          >
            {layout.blobs.map((b, i) => (
              <Blob key={b.kind} index={i} spec={b} glide={glide} scene={scene} clock={idle.seconds} paint={BLOB_PAINT[b.kind]} theme={theme} />
            ))}
            {nobody ? null : (
              <Threads motion={motion} live={live} rest={rest} scene={scene} width={layout.width} height={layout.height} />
            )}
            {placesOf(motion, nobody).map((i) => (
              <EmptyPlace
                // The same view when the first person comes: their thread hangs there already.
                key={i === 0 && (nobody || glide?.hangs) ? PLACE : motion.petals[i].id}
                index={i}
                motion={motion}
                live={live}
                rest={rest}
                scene={scene}
                width={layout.width}
                height={layout.height}
                still={reduceMotion}
              />
            ))}
            <Joins
              motion={motion}
              drawn={drawn}
              live={live}
              rest={rest}
              width={layout.width}
              height={layout.height}
              reduceMotion={reduceMotion}
              onDrawn={(join) => onJoinDrawn?.(join)}
            />
          </View>
          <MeNode
            meRef={meRef}
            face={myFace}
            cx={motion.cx}
            cy={motion.cy}
            live={live}
            rest={rest}
            pull={mePull}
            reduceMotion={reduceMotion}
            idle={idle}
            onPress={pressMe}
          />
          {motion.petals.map((p, i) => {
            const person = people.find((q) => q.id === p.id);
            return person ? (
              <PetalNode
                key={p.id}
                index={i}
                person={person}
                cx={motion.cx}
                cy={motion.cy}
                live={live}
                rest={rest}
                glide={glide}
                scene={scene}
                pull={pulls[i]}
                reduceMotion={reduceMotion}
                node={fit.node}
                theme={theme}
                onPress={press}
              />
            ) : null;
          })}
          {onPressJoin ? <JoinTargets layout={layout} drawn={drawn} onPress={onPressJoin} /> : null}
        </>
      ) : null}
    </View>
  );
}

/** Where everybody stands, for these people, in this window and at this text size. */
function useFit(size: { width: number; height: number } | null, { top, bottom }: { top: number; bottom: number }) {
  const { space } = useTheme();
  const bloomName = useLineHeight('bloomName');
  const captionStrong = useLineHeight('captionStrong');
  const caption = useLineHeight('caption');
  return useCallback(
    (people: NetworkPerson[]): Fit | null => {
      if (!size) return null;
      const input = {
        people: people.length,
        width: size.width,
        line: { bloomName, captionStrong, caption },
        faces: avatarSizes,
        gap: space[1],
        padX: space[2],
      };
      const nobody = people.length === 0;
      const band = { ...size, topClear: top, bottomClear: size.height - bottom, people: nobody ? NOBODY : people };
      return firstThatFits(band, nobody ? placeSizes(input) : nodeSizes(input));
    },
    [size, top, bottom, bloomName, captionStrong, caption, space],
  );
}

function useArrivalTimes({ motion: { durations, springs } }: Theme): ArrivalTimes {
  return useMemo(
    () => ({
      glide: durations.progress,
      // The thread leaves You while the last of them still move.
      lead: { moves: durations.progress - durations.standard / 2, still: durations.standard },
      draw: durations.placeThread,
      stagger: durations.placeStagger,
      pop: springs.popupPop.duration,
      name: durations.listIn,
      settle: durations.standard,
      reduced: durations.reduced,
    }),
    [durations, springs],
  );
}

/** A soft flat shape. Its outline is fixed; the slow morph and the way to a new place are transforms, so it never redraws. */
function Blob({
  index,
  spec,
  glide,
  scene,
  clock,
  paint,
  theme,
}: {
  index: number;
  spec: BlobSpec;
  glide: Glide | undefined;
  scene: SharedValue<number>;
  clock: SharedValue<number>;
  paint: { color: ColorToken; opacity: number };
  theme: Theme;
}) {
  const { rate, phase } = spec;
  const style = useAnimatedStyle(() => {
    const a = clock.get() * rate + phase;
    const from = glide?.blobs[index] ?? { x: 0, y: 0, size: 1 };
    const left = 1 - glidedAt(glide, scene.get());
    return {
      transform: [
        { translateX: from.x * left },
        { translateY: from.y * left },
        { scale: 1 + (from.size - 1) * left },
        { rotate: `${MOTION.morphTurn * Math.sin(a * 0.7)}rad` },
        { scaleX: 1 + MOTION.morphScale * Math.sin(a) },
        { scaleY: 1 + MOTION.morphScale * Math.sin(a * 1.3 + 1) },
      ],
    };
  });
  return (
    <Animated.View
      style={[{ position: 'absolute', left: spec.left, top: spec.top, width: spec.width, height: spec.height }, style]}
    >
      <Svg width={spec.width} height={spec.height} {...decorativeSvg}>
        <Path d={spec.d} fill={theme.colors[paint.color]} fillOpacity={paint.opacity} />
      </Svg>
    </Animated.View>
  );
}

/** A finger or a pointer anywhere on the map, faces included. */
const onTouch = (wake: () => void) => (Platform.OS === 'web' ? { onPointerDown: wake } : { onTouchStart: wake });

/** Fixes handoff F10: on web a touch on the bloom never scrolls, zooms or refreshes the page. */
const webNoPageGesture = Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : null;

const styles = StyleSheet.create({
  noTouch: { pointerEvents: 'none' },
});
