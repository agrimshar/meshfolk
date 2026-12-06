import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, StyleSheet, View, type AccessibilityActionEvent, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
  type PanGestureActiveEvent,
} from 'react-native-gesture-handler';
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
import { scheduleOnRN } from 'react-native-worklets';
import { useIsFocused } from 'expo-router';

import { useReducedMotion } from '@/lib/accessibility';
import { haptics } from '@/lib/haptics';
import { radius, useTheme, type ColorToken, type Theme } from '@/theme';

import { Avatar, avatarSizes } from './Avatar';
import { decorativeSvg } from './decorative';
import { registerDevTarget } from './network-graph/dev';
import {
  contoursPath,
  edgesPath,
  getBloomLayout,
  livePetals,
  MAX_PETALS,
  MOTION,
  PULL_LIMIT,
  softLimit,
  softLimitInverse,
  TAP_SLOP,
  threadLoopPath,
  type BlobSpec,
  type BloomMotion,
  type NodeMetrics,
} from './network-graph/geometry';
import { releasePull, type Pull } from './network-graph/pull';
import { GlowRing } from './network-graph/GlowRing';
import { Text } from './Text';
import { useFrameInsets } from './useFrameInsets';

/**
 * OWNED BY ANOTHER AGENT. Do not build it in a screen task; use it.
 *
 * The Network tab's line-art bloom (.mf-bloom, .mf-bloom-art, .mf-bloom-edge,
 * .mf-bloom-contour, .mf-bloom-blob--pine|fog|slate, .mf-bloom-thread, .mf-bloom-hair,
 * .mf-bloom-node, .mf-bloom-name, .mf-net-me). Full spec:
 * mf/meshfolk-design-export/design-system/components/NetworkGraph/README.md; frames
 * Network.html, NetworkDark.html, NetworkMany.html.
 *
 * Contract:
 * - Fills its parent (absolute, full bleed, under the glass search bar and tab bar).
 *   The Network screen renders it first, behind everything.
 * - You: <Avatar size="me" face={myFace}/> at the heart, x = 50%, in the band
 *   between the search bar and the All people pill as far down it as on the frame (420 of
 *   844). On a very short screen You move up or down just enough for a face to fit above
 *   and below. A tap (under TAP_SLOP, 10px, of movement) plays a light haptic and calls
 *   onPressMe (Your profile). A drag pulls the heart like a petal: You follow the finger
 *   (soft limit 110px), every petal stretches from its face to You, and the heart springs
 *   home with theme.motion.springs.petal. Role button, label "Your profile". `meRef` is
 *   the outer view of the face at rest (the tour measures it). A <GlowRing/> (a crisp ring
 *   that turns slowly, over two soft halos that drift and breathe) circles the face and moves
 *   with it: it says the face is the way in to Your profile and its settings, and the press
 *   target (12px bigger on every side) covers the ring. The glow is above the petals (You is
 *   the top layer) and behind the face. It animates (UI thread) while the bloom is focused,
 *   not paused and Reduce Motion is off, with or without petals; otherwise it holds still.
 * - Petals for the first 8 of `people` (the caller orders them by closeness); everyone
 *   after that is the ribbon of hairlines (12 lines with 8 people or fewer, 24 with more,
 *   never more than 300). No names, no counts for the ribbon.
 * - Each petal tip: <Avatar size="md" halo="bloom" face={p.face}/> with the first name
 *   in <Text variant="bloomName"/> on a `surface` pill (padding 1px 8px) 4px under it.
 *   Under 360px of width (COMPACT_WIDTH): size "bloomSm" (44px) and
 *   <Text variant="captionStrong"/> (12/16), one type step down.
 *   A tap without movement calls onPressPerson(p.id) (opens the person popup); a drag
 *   stretches the petal (soft limit 110px) and springs back on release with
 *   theme.motion.springs.petal. Releasing a pull (a petal or You) plays haptics.light().
 *   Role button, label "{firstName}".
 * - Idle sway, shimmer and blob morph run on the UI thread (Reanimated worklets);
 *   Reduce Motion and `paused` stop them, pulling still works.
 * - Web: the whole bloom has CSS touch-action none, so a pull never scrolls or refreshes
 *   the page.
 * - Colours from the theme only (see the README's opacities); same drawing in dark.
 * - The art has role image, label "Your network: the people you met, and one line for
 *   each of everyone else".
 * - Never draws friends of friends, never shows a count.
 * - With 0 people the screen shows <EmptyState scene="alone"/> instead; this component
 *   is not rendered.
 *
 * How it is built (geometry and its tests: src/components/network-graph/):
 * - Layout: each person's direction comes from a hash of their id; the petals are spread
 *   evenly in that order, so the same people always get the same picture, whatever the
 *   closeness order, and a newcomer shifts the others by less than a slot. The bloom's
 *   size follows the smaller of the width and the band between the search bar and the
 *   All people pill. Faces and names stay inside that band, inside the screen and clear
 *   of each other (small screens push touching faces apart). Cached per set of people
 *   and screen size.
 * - Drawing: 3 layers. The soft shapes are static paths that morph with a transform. The
 *   hairlines and the thread's two ends are one static Svg that never redraws. Petal
 *   edges, contours and the thread near You (its loop through the petals) are 3 paths
 *   (all edges in one, all contours in one) whose `d` a worklet rebuilds each frame from
 *   one shared clock and the pulls.
 * - Idle motion pauses when the tab is not focused and with Reduce Motion.
 *
 * Used by: 06-Network, 07-NetworkMany, 35-TipNetwork, 52-NetworkDark.
 */
export type NetworkPerson = {
  id: string;
  firstName: string;
  /** profiles.avatar */
  face: number;
};

export type NetworkGraphProps = {
  myFace: number;
  /** Everyone you met, closest first (latest chat or meeting). */
  people: NetworkPerson[];
  onPressPerson: (id: string) => void;
  /** A tap on your own face at the heart, ring included (fixes handoff F9): Network opens Your profile (the way to its settings). */
  onPressMe: () => void;
  /** Stop the idle motion (Network: while the search panel covers the bloom). Pulling still works. @default false */
  paused?: boolean;
  /** The outer view of your face at rest, for measureInWindow (the guided tour). */
  meRef?: Ref<ViewRef>;
};

/** A ref to a native view, for measureInWindow. */
export type ViewRef = ComponentRef<typeof View>;

const ART_LABEL = 'Your network: the people you met, and one line for each of everyone else';
/** Fixes handoff F9: the label of your face at the heart. */
const ME_LABEL = 'Your profile';
/** Fixes handoff F10: under this width faces are 44px and names one type step down. */
const COMPACT_WIDTH = 360;

/** Network.html: the screen's top padding; the search bar (space-14 tall) starts here. */
const SEARCH_TOP = 56;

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

function nodeMetrics(theme: Theme, compact: boolean): NodeMetrics {
  const name = compact ? theme.type.captionStrong : theme.type.bloomName;
  return {
    avatar: compact ? avatarSizes.bloomSm : avatarSizes.md,
    // .mf-avatar--bloom: 3px surface, then 1px outline.
    halo: 4,
    gap: theme.space[1],
    nameHeight: (name.lineHeight ?? 16) + 2,
    namePadX: theme.space[2],
    // Layout estimate of one character: 7.2px at 13px, the same at 12px is 6.65px.
    charWidth: compact ? 6.65 : 7.2,
    maxNameWidth: 96,
    meRadius: avatarSizes.me / 2 + 6,
  };
}

export function NetworkGraph({ myFace, people, onPressPerson, onPressMe, paused = false, meRef }: NetworkGraphProps): ReactNode {
  const theme = useTheme();
  const frame = useFrameInsets();
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const width = Math.round(e.nativeEvent.layout.width);
    const height = Math.round(e.nativeEvent.layout.height);
    setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
  }, []);

  const compact = size !== null && size.width < COMPACT_WIDTH;
  const node = useMemo(() => nodeMetrics(theme, compact), [theme, compact]);
  const topClear = frame.top(SEARCH_TOP) + theme.space[14];
  const bottomInset = frame.bottom(theme.layout.allPeopleBottom) + theme.space[12];

  const layout = useMemo(
    () =>
      size
        ? getBloomLayout({
            width: size.width,
            height: size.height,
            topClear,
            bottomClear: size.height - bottomInset,
            people,
            node,
          })
        : null,
    [size, topClear, bottomInset, people, node],
  );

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
      {layout && motion ? (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={ART_LABEL}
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
                node={node}
                compact={compact}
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

const ACTIVATE = [{ name: 'activate' as const }];

/**
 * Extra press area round your face, so a tap on the glow ring counts. It is padding with
 * an equal negative margin on the pressable view (the face does not move, the outer box
 * keeps its size): a hitSlop in the gesture config reaches only native touches, since on
 * web the pointer events never leave the element's own box.
 */
const ME_HIT_SLOP = 12;

/**
 * The drag that pulls a petal or You: it follows the finger through the soft limit and,
 * on release, springs home (pull.ts) with a light haptic. Starts after TAP_SLOP of
 * movement; less than that is a tap.
 */
function usePullGesture(pull: Pull, reduceMotion: boolean) {
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const dragging = useSharedValue(false);

  const panConfig = useMemo(
    () => ({
      minDistance: TAP_SLOP,
      activeCursor: 'grabbing' as const,
      onActivate: () => {
        'worklet';
        // Caught mid-wobble: continue from where the face is.
        const [rx, ry] = softLimitInverse(pull.x.get(), pull.y.get(), PULL_LIMIT);
        startX.set(rx);
        startY.set(ry);
        dragging.set(true);
      },
      onUpdate: (e: PanGestureActiveEvent) => {
        'worklet';
        const [x, y] = softLimit(startX.get() + e.translationX, startY.get() + e.translationY, PULL_LIMIT);
        pull.x.set(x);
        pull.y.set(y);
      },
      onDeactivate: (e: PanGestureActiveEvent) => {
        'worklet';
        dragging.set(false);
        releasePull(pull, e.velocityX, e.velocityY, reduceMotion);
        // Fixes handoff F16: "Petal or self face released after a pull".
        scheduleOnRN(haptics.light);
      },
      onFinalize: () => {
        'worklet';
        // Cancelled without a release (the system took the touch): go home anyway.
        if (dragging.get()) {
          dragging.set(false);
          releasePull(pull, 0, 0, reduceMotion);
        }
      },
    }),
    [pull, reduceMotion, startX, startY, dragging],
  );
  return usePanGesture(panConfig);
}

/** A face and first name at a petal tip: tap to open, drag to pull the petal. */
const PetalNode = memo(function PetalNode({
  index,
  person,
  cx,
  cy,
  live,
  rest,
  pull,
  reduceMotion,
  node,
  compact,
  theme,
  onPress,
}: {
  index: number;
  person: NetworkPerson;
  cx: number;
  cy: number;
  live: SharedValue<number[]>;
  rest: number[];
  pull: Pull;
  reduceMotion: boolean;
  node: NodeMetrics;
  compact: boolean;
  theme: Theme;
  onPress: (id: string) => void;
}) {
  const boxW = node.maxNameWidth + node.namePadX * 2 + theme.space[2];
  const boxH = node.avatar + node.gap + node.nameHeight;
  const { id, firstName } = person;

  // The node is centred on the petal tip, as .mf-bloom-node (translate -50%, -50%). The
  // tip is the heart (with You's pull, the last two numbers of the frame) plus the axis.
  const size = rest.length;
  const position = useAnimatedStyle(() => {
    const now = live.get();
    const l = now.length === size ? now : rest;
    const k = size - 2;
    return {
      transform: [
        { translateX: cx + l[k] + l[index * 4] - boxW / 2 },
        { translateY: cy + l[k + 1] + l[index * 4 + 1] - boxH / 2 },
      ],
    };
  });

  const pan = usePullGesture(pull, reduceMotion);

  const tapConfig = useMemo(
    () => ({
      maxDistance: TAP_SLOP,
      runOnJS: true,
      onActivate: () => onPress(id),
    }),
    [onPress, id],
  );
  const tap = useTapGesture(tapConfig);
  const gesture = useCompetingGestures(pan, tap);

  const onAccessibilityAction = useCallback(
    (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate') onPress(id);
    },
    [onPress, id],
  );

  // Web renders the node as a <button>. A mouse or touch tap is the tap gesture above; a
  // click with detail 0 comes from the keyboard (Enter, Space) or a screen reader.
  const webProps = useMemo<object>(
    () =>
      Platform.OS === 'web'
        ? {
            // Safari's Tab skips a <button> without a tabindex.
            tabIndex: 0,
            onClick: (e: { detail?: number }) => {
              if (e.detail === 0) onPress(id);
            },
          }
        : {},
    [onPress, id],
  );

  return (
    <Animated.View style={[styles.nodeBox, { width: boxW, height: boxH }, position]}>
      <GestureDetector gesture={gesture} touchAction="none" userSelect="none">
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={firstName}
          accessibilityActions={ACTIVATE}
          onAccessibilityAction={onAccessibilityAction}
          style={[styles.node, { gap: node.gap }, webCursor]}
          {...webProps}
        >
          <Avatar face={person.face} size={compact ? 'bloomSm' : 'md'} halo="bloom" />
          <View
            style={{
              maxWidth: node.maxNameWidth + node.namePadX * 2,
              paddingHorizontal: node.namePadX,
              paddingVertical: 1,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Text variant={compact ? 'captionStrong' : 'bloomName'} numberOfLines={1}>
              {firstName}
            </Text>
          </View>
        </View>
      </GestureDetector>
    </Animated.View>
  );
});

/**
 * You at the heart (.mf-net-me): tap for Your profile (the way to its settings), drag to
 * pull the heart. A GlowRing circles the face, absolute inside the pressable view, so it
 * follows the pull with the face. The pressable view has ME_HIT_SLOP (12px) of padding and
 * the same negative margin, so the target covers the ring. The outer view stays at rest and keeps its size
 * (meRef measures it); the inner one follows You's pull.
 */
const MeNode = memo(function MeNode({
  meRef,
  face,
  cx,
  cy,
  live,
  rest,
  pull,
  reduceMotion,
  glow,
  onPress,
}: {
  meRef?: Ref<ViewRef>;
  face: number;
  cx: number;
  cy: number;
  live: SharedValue<number[]>;
  rest: number[];
  pull: Pull;
  reduceMotion: boolean;
  /** Whether the glow ring moves (focused, not paused, Reduce Motion off). */
  glow: boolean;
  onPress: () => void;
}) {
  const half = avatarSizes.me / 2;
  const size = rest.length;
  const follow = useAnimatedStyle(() => {
    const now = live.get();
    const l = now.length === size ? now : rest;
    return { transform: [{ translateX: l[size - 2] }, { translateY: l[size - 1] }] };
  });

  const pan = usePullGesture(pull, reduceMotion);
  const tapConfig = useMemo(
    () => ({
      maxDistance: TAP_SLOP,
      runOnJS: true,
      onActivate: () => {
        haptics.light();
        onPress();
      },
    }),
    [onPress],
  );
  const tap = useTapGesture(tapConfig);
  const gesture = useCompetingGestures(pan, tap);

  const onAccessibilityAction = useCallback(
    (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate') onPress();
    },
    [onPress],
  );
  // Web: as on a petal, a click with detail 0 is the keyboard or a screen reader; a mouse
  // or touch tap is the tap gesture, and the click after a pull (detail 1) is ignored.
  const webProps = useMemo<object>(
    () =>
      Platform.OS === 'web'
        ? {
            // Safari's Tab skips a <button> without a tabindex.
            tabIndex: 0,
            onClick: (e: { detail?: number }) => {
              if (e.detail === 0) onPress();
            },
          }
        : {},
    [onPress],
  );

  return (
    <View
      ref={meRef}
      collapsable={false}
      testID="network-me"
      style={[styles.me, { left: cx - half, top: cy - half, width: avatarSizes.me, height: avatarSizes.me }]}
    >
      <Animated.View style={follow}>
        <GestureDetector gesture={gesture} touchAction="none" userSelect="none">
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={ME_LABEL}
            accessibilityActions={ACTIVATE}
            onAccessibilityAction={onAccessibilityAction}
            style={[styles.meTarget, webCursor]}
            {...webProps}
          >
            {/* A zero-size anchor on the face's corner: the glow draws round the face, behind it, over the target's padding. */}
            <View style={styles.meRingAnchor}>
              <GlowRing size={avatarSizes.me} animate={glow} />
            </View>
            <Avatar face={face} size="me" />
          </View>
        </GestureDetector>
      </Animated.View>
    </View>
  );
});

/** .mf-bloom-node: cursor grab (web only; React Native has no cursor). */
const webCursor = Platform.OS === 'web' ? ({ cursor: 'grab' } as object) : null;

/** Fixes handoff F10: on web a touch on the bloom never scrolls, zooms or refreshes the page. */
const webNoPageGesture = Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : null;

const styles = StyleSheet.create({
  noTouch: { pointerEvents: 'none' },
  me: { position: 'absolute', zIndex: 3 },
  // Round, so the web focus outline and the web hit area follow the ring.
  meTarget: { padding: ME_HIT_SLOP, margin: -ME_HIT_SLOP, borderRadius: radius.pill },
  meRingAnchor: { position: 'absolute', left: ME_HIT_SLOP, top: ME_HIT_SLOP, width: 0, height: 0 },
  nodeBox: { position: 'absolute', left: 0, top: 0, alignItems: 'center', pointerEvents: 'box-none', zIndex: 2 },
  node: { alignItems: 'center' },
});
