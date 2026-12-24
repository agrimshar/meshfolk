import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  makeMutable,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useIsFocused } from 'expo-router';

import { useReducedMotion } from '@/lib/accessibility';
import { useTheme, type ColorToken, type Theme } from '@/theme';

import { avatarSizes } from './Avatar';
import { decorativeSvg } from './decorative';
import { registerDevTarget } from './network-graph/dev';
import {
  contoursPath,
  edgesPath,
  firstThatFits,
  livePetals,
  MAX_PETALS,
  MOTION,
  threadLoopPath,
  type BlobSpec,
  type BloomMotion,
} from './network-graph/geometry';
import { Joins } from './network-graph/Joins';
import { MeNode, PetalNode } from './network-graph/nodes';
import type { Pull } from './network-graph/pull';
import { nodeSizes } from './network-graph/sizes';
import type { NetworkJoin, NetworkPerson, ViewRef } from './network-graph/types';
import { useLineHeight } from './useLineHeight';

export type { NetworkJoin, NetworkPerson, ViewRef } from './network-graph/types';

/**
 * The map of my people on the Network tab: You at the heart, a petal of pencil lines to each of the
 * eight closest, and a ribbon of hairlines for everyone else. Fills its parent and is drawn first,
 * behind the search bar. From the design export (.mf-bloom-*, frames 06, 07, 52; its README is in
 * mf/meshfolk-design-export/design-system/components/NetworkGraph/).
 *
 * - A place for each person. The direction comes from their id, so the same people always get the
 *   same picture, whatever the order they come in; a newcomer moves the others by less than a slot.
 *   Everybody stays inside the band that `insets` leaves, apart and clear of You.
 * - Sizes (network-graph/sizes.ts): the first in which everybody fits. One to three people get a
 *   64px face and, under the name, what they can help with (`helps`); more get 48px and the name;
 *   under 360px of width, or where that does not fit, 44px and a name one step down. Where even that
 *   is too much (a short phone at large text), fewer of them. Every face is a press target of 48px
 *   or more.
 * - A tap opens the person (`onPressPerson`), and on You Your profile (`onPressMe`). A drag pulls
 *   the petal, or the heart with every petal, and it springs home.
 * - The ring that turns round You says it is a way in (network-graph/GlowRing.tsx).
 * - `joins`: a hand-drawn thread between two people I introduced to each other, when both have a
 *   petal. A `fresh` one draws itself, then calls `onJoinDrawn`.
 * - Idle motion runs on the UI thread. It stops with Reduce Motion, while `paused`, and while the
 *   tab is not in front. Web: a pull never scrolls the page.
 * - Screen readers: the drawing is one image with a sentence, then You, then each person as a
 *   button. Never a friend of a friend, never a count. The full list is the People screen.
 * - With nobody the screen shows its empty state, not this.
 *
 * Drawing (network-graph/geometry.ts, with tests): soft shapes that morph by a transform; one still
 * Svg for the hairlines; one whose three paths a worklet rebuilds each frame from one clock and
 * the pulls; the threads, the same way.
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
  joins?: readonly NetworkJoin[];
  onJoinDrawn?: (join: NetworkJoin) => void;
  /** The outer view of your face at rest, for measureInWindow (the guided tour). */
  meRef?: Ref<ViewRef>;
};

const ART_LABEL = 'Your network: you in the middle, and the people you met around you.';
const NO_JOINS: readonly NetworkJoin[] = [];

/** "A thread joins Sam and Priya." for each thread in the picture. */
function joinsLabel(joins: readonly NetworkJoin[], people: readonly NetworkPerson[], shown: readonly { id: string }[]): string {
  const petals = new Map(people.filter((p) => shown.some((s) => s.id === p.id)).map((p) => [p.id, p.firstName]));
  return joins
    .filter((j) => petals.has(j.a) && petals.has(j.b))
    .map((j) => ` A thread joins ${petals.get(j.a)} and ${petals.get(j.b)}.`)
    .join('');
}

/** Line weights and opacities: meshfolk.css .mf-bloom-* (tokens.json has no line weights). */
const PAINT = {
  edge: { width: 0.5, opacity: 0.32 },
  contour: { width: 0.3, opacity: 0.16 },
  hair: { width: 0.3, opacity: 0.1 },
  thread: { width: 0.5, opacity: 0.3 },
} as const;

const BLOB_PAINT: Record<BlobSpec['kind'], { color: ColorToken; opacity: number }> = {
  pine: { color: 'secondaryContainer', opacity: 0.7 },
  fog: { color: 'primaryContainer', opacity: 0.8 },
  slate: { color: 'tintFog', opacity: 0.32 },
};

/** Longest idle step: after a pause the motion resumes where it stopped. */
const MAX_STEP_MS = 64;

const AnimatedPath = Animated.createAnimatedComponent(Path);

export function NetworkGraph({
  myFace,
  people,
  onPressPerson,
  onPressMe,
  paused = false,
  insets,
  joins = NO_JOINS,
  onJoinDrawn,
  meRef,
}: NetworkGraphProps): ReactNode {
  const theme = useTheme();
  const bloomName = useLineHeight('bloomName');
  const captionStrong = useLineHeight('captionStrong');
  const caption = useLineHeight('caption');
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const width = Math.round(e.nativeEvent.layout.width);
    const height = Math.round(e.nativeEvent.layout.height);
    setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
  }, []);

  const { top, bottom } = insets;
  const fit = useMemo(() => {
    if (!size) return null;
    const sizes = nodeSizes({
      people: people.length,
      width: size.width,
      line: { bloomName, captionStrong, caption },
      faces: avatarSizes,
      gap: theme.space[1],
      padX: theme.space[2],
    });
    return firstThatFits({ ...size, topClear: top, bottomClear: size.height - bottom, people }, sizes);
  }, [size, top, bottom, people, bloomName, captionStrong, caption, theme.space]);
  const layout = fit?.layout ?? null;

  // What the UI thread needs, without the long static paths.
  const motion = useMemo<BloomMotion | null>(
    () =>
      layout
        ? {
            cx: layout.cx,
            cy: layout.cy,
            petals: layout.petals,
            loopOrder: layout.loopOrder,
            contourScales: layout.contourScales,
            threadPrev: layout.threadPrev,
            threadNext: layout.threadNext,
            threadPrev2: layout.threadPrev2,
            threadNext2: layout.threadNext2,
          }
        : null,
    [layout],
  );

  // One pull per petal slot, made once (hooks cannot be called in a loop).
  const pulls = useMemo<Pull[]>(
    () => Array.from({ length: MAX_PETALS }, () => ({ x: makeMutable(0), y: makeMutable(0) })),
    [],
  );
  // Your own pull: the heart.
  const mePull = useMemo<Pull>(() => ({ x: makeMutable(0), y: makeMutable(0) }), []);

  // The idle clock, in seconds. Only this moves while nobody touches the bloom.
  const clock = useSharedValue(0);
  const lastFrame = useSharedValue(-1);
  const idle = useFrameCallback((info) => {
    'worklet';
    const prev = lastFrame.get();
    lastFrame.set(info.timestamp);
    if (prev < 0) return;
    clock.set(clock.get() + Math.min(info.timestamp - prev, MAX_STEP_MS) / 1000);
  }, false);
  const animate = focused && !paused && !reduceMotion && motion !== null && motion.petals.length > 0;
  useEffect(() => {
    lastFrame.set(-1);
    idle.setActive(animate);
  }, [animate, idle, lastFrame]);

  const live = useDerivedValue(() => {
    if (!motion) return [];
    const pull: number[] = [];
    for (let i = 0; i < motion.petals.length; i++) pull.push(pulls[i].x.get(), pulls[i].y.get());
    return livePetals(motion.petals, clock.get(), pull, mePull.x.get(), mePull.y.get());
  });
  // The pose at rest, for the frame where the petals changed but `live` has not caught up.
  const rest = useMemo(() => (motion ? livePetals(motion.petals, 0, []) : []), [motion]);

  // Development builds: let the gallery pull a petal where no finger can (network-graph/dev.ts).
  useEffect(() => {
    if (!__DEV__ || !motion) return undefined;
    return registerDevTarget({ pulls, petals: motion.petals, reduceMotion });
  }, [pulls, motion, reduceMotion]);

  // The latest callback, for gestures made once.
  const onPressRef = useRef(onPressPerson);
  useLayoutEffect(() => {
    onPressRef.current = onPressPerson;
  });
  const press = useCallback((id: string) => onPressRef.current(id), []);
  const onPressMeRef = useRef(onPressMe);
  useLayoutEffect(() => {
    onPressMeRef.current = onPressMe;
  });
  const pressMe = useCallback(() => onPressMeRef.current(), []);

  const lineColor = theme.colors.onSurfaceVariant;

  return (
    <View style={[StyleSheet.absoluteFill, webNoPageGesture]} onLayout={onLayout}>
      {fit && layout && motion ? (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={ART_LABEL + joinsLabel(joins, people, layout.petals)}
            style={[StyleSheet.absoluteFill, styles.noTouch]}
          >
            {layout.blobs.map((b) => (
              <Blob key={b.kind} spec={b} clock={clock} paint={BLOB_PAINT[b.kind]} theme={theme} />
            ))}
            <StaticArt
              width={layout.width}
              height={layout.height}
              ribbonPath={layout.ribbonPath}
              threadPath={layout.threadEndsPath}
              color={lineColor}
            />
            <LiveArt
              motion={motion}
              live={live}
              rest={rest}
              clock={clock}
              width={layout.width}
              height={layout.height}
              color={lineColor}
            />
            <Joins
              motion={motion}
              joins={joins}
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
            glow={focused && !paused && !reduceMotion}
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
                pull={pulls[i]}
                reduceMotion={reduceMotion}
                node={fit.node}
                theme={theme}
                onPress={press}
              />
            ) : null;
          })}
        </>
      ) : null}
    </View>
  );
}

/** Hairlines and the two ends of the thread. Drawn once per layout; never redraws. */
const StaticArt = memo(function StaticArt({
  width,
  height,
  ribbonPath,
  threadPath,
  color,
}: {
  width: number;
  height: number;
  ribbonPath: string;
  threadPath: string;
  color: string;
}) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...decorativeSvg}>
      <Path d={ribbonPath} fill="none" stroke={color} strokeWidth={PAINT.hair.width} strokeOpacity={PAINT.hair.opacity} />
      <Path
        d={threadPath}
        fill="none"
        stroke={color}
        strokeWidth={PAINT.thread.width}
        strokeOpacity={PAINT.thread.opacity}
        strokeLinecap="round"
      />
    </Svg>
  );
});

/** Petal edges, contours and the thread's loop: three paths rebuilt each frame on the UI thread. */
function LiveArt({
  motion,
  live,
  rest,
  clock,
  width,
  height,
  color,
}: {
  motion: BloomMotion;
  live: SharedValue<number[]>;
  rest: number[];
  clock: SharedValue<number>;
  width: number;
  height: number;
  color: string;
}) {
  // First frame, drawn in JS so the art is there before any worklet runs.
  const first = useMemo(
    () => ({ contours: contoursPath(motion, rest, 0), edges: edgesPath(motion, rest), thread: threadLoopPath(motion, rest) }),
    [motion, rest],
  );
  const size = rest.length;
  const contourProps = useAnimatedProps(() => {
    const l = live.get();
    return { d: contoursPath(motion, l.length === size ? l : rest, clock.get()) };
  });
  const edgeProps = useAnimatedProps(() => {
    const l = live.get();
    return { d: edgesPath(motion, l.length === size ? l : rest) };
  });
  const threadProps = useAnimatedProps(() => {
    const l = live.get();
    return { d: threadLoopPath(motion, l.length === size ? l : rest) };
  });
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...decorativeSvg}>
      <AnimatedPath
        d={first.contours}
        animatedProps={contourProps}
        fill="none"
        stroke={color}
        strokeWidth={PAINT.contour.width}
        strokeOpacity={PAINT.contour.opacity}
      />
      <AnimatedPath
        d={first.edges}
        animatedProps={edgeProps}
        fill="none"
        stroke={color}
        strokeWidth={PAINT.edge.width}
        strokeOpacity={PAINT.edge.opacity}
        strokeLinejoin="round"
      />
      <AnimatedPath
        d={first.thread}
        animatedProps={threadProps}
        fill="none"
        stroke={color}
        strokeWidth={PAINT.thread.width}
        strokeOpacity={PAINT.thread.opacity}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** A soft flat shape. Its outline is fixed; the slow morph is a transform, so it never redraws. */
function Blob({
  spec,
  clock,
  paint,
  theme,
}: {
  spec: BlobSpec;
  clock: SharedValue<number>;
  paint: { color: ColorToken; opacity: number };
  theme: Theme;
}) {
  const { rate, phase } = spec;
  const style = useAnimatedStyle(() => {
    const a = clock.get() * rate + phase;
    return {
      transform: [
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

/** Fixes handoff F10: on web a touch on the bloom never scrolls, zooms or refreshes the page. */
const webNoPageGesture = Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : null;

const styles = StyleSheet.create({
  noTouch: { pointerEvents: 'none' },
});
