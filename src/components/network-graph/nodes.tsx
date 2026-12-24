// The two things to press on the bloom: a person at a petal's tip, and You at the heart. Tap to
// open, drag to pull.
import { memo, useCallback, useMemo, type Ref } from 'react';
import { Platform, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
  type PanGestureActiveEvent,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import { radius, type Theme } from '@/theme';

import { Avatar, avatarSizes } from '../Avatar';
import { Text } from '../Text';
import { PULL_LIMIT, softLimit, softLimitInverse, TAP_SLOP } from './geometry';
import { GlowRing } from './GlowRing';
import { releasePull, type Pull } from './pull';
import { helpLine, type NodeSize } from './sizes';
import type { NetworkPerson, ViewRef } from './types';

/** Fixes handoff F9: the label of your face at the heart. */
const ME_LABEL = 'Your profile';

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
export const PetalNode = memo(function PetalNode({
  index,
  person,
  cx,
  cy,
  live,
  rest,
  pull,
  reduceMotion,
  node,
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
  node: NodeSize;
  theme: Theme;
  onPress: (id: string) => void;
}) {
  const boxW = node.maxNameWidth + node.namePadX * 2 + theme.space[2];
  const boxH = node.avatar + node.gap + node.nameHeight;
  const { id, firstName } = person;
  const line = helpLine(person.helps, node);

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
          accessibilityLabel={[firstName, person.helps?.join(', ')].filter(Boolean).join('. ')}
          accessibilityActions={ACTIVATE}
          onAccessibilityAction={onAccessibilityAction}
          style={[styles.node, { gap: node.gap, minWidth: theme.layout.minTouch }, webCursor]}
          {...webProps}
        >
          <Avatar face={person.face} size={node.face} halo="bloom" />
          <View
            style={{
              maxWidth: node.maxNameWidth + node.namePadX * 2,
              paddingHorizontal: node.namePadX,
              paddingVertical: 1,
              borderRadius: line ? theme.radius.md : theme.radius.pill,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Text variant={node.name} align="center" numberOfLines={1}>
              {firstName}
            </Text>
            {line ? (
              <Text variant="caption" color="onSurfaceVariant" align="center" numberOfLines={node.lines}>
                {line}
              </Text>
            ) : null}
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
export const MeNode = memo(function MeNode({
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

const styles = StyleSheet.create({
  me: { position: 'absolute', zIndex: 3 },
  // Round, so the web focus outline and the web hit area follow the ring.
  meTarget: { padding: ME_HIT_SLOP, margin: -ME_HIT_SLOP, borderRadius: radius.pill },
  meRingAnchor: { position: 'absolute', left: ME_HIT_SLOP, top: ME_HIT_SLOP, width: 0, height: 0 },
  nodeBox: { position: 'absolute', left: 0, top: 0, alignItems: 'center', pointerEvents: 'box-none', zIndex: 2 },
  node: { alignItems: 'center' },
});
