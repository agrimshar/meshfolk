import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Avatar, avatarSizes, Text } from '@/components';
import { durations, easings, springs, useTheme } from '@/theme';

/** Bump handoff: the shockwave ring grows past the screen's edges over 450ms, opacity 0.5 to 0. */
const WAVE_MS = 450;
const WAVE_OPACITY = 0.5;
/** Bump handoff: the ring is a flat 2px line. */
const WAVE_STROKE = 2;
/** Bump handoff: the Meet content takes the hit, scale 0.97 back to 1 on a spring. */
const SQUASH_SCALE = 0.97;
/** Bump handoff: my avatar and the "?" disc are 40px each. */
const DISC = 40;
/** decided: the discs' centres sit this far from the screen centre (8px apart at the closest). */
const ORBIT_RADIUS = 24;
/** decided: one full turn of the two discs. */
const ORBIT_MS = 1_400;
/** The "?" disc border, as the Ask popup's unknown disc (IntroChain). */
const MARK_BORDER = 1.5;

/**
 * The shared values behind the bump's impact and the finding discs, and the three moves the
 * state machine (useBump) plays on them. Every move runs on the UI thread; calling one from the
 * sensor callback costs no render. With `reduced` (Reduce Motion) start() plays nothing.
 */
export type BumpImpactController = {
  wave: SharedValue<number>;
  squash: SharedValue<number>;
  orbit: SharedValue<number>;
  radius: SharedValue<number>;
  discs: SharedValue<number>;
  mark: SharedValue<number>;
  /** The impact: the shockwave, the squash, and the discs start to circle. */
  start: (reduced: boolean) => void;
  /** A match: the discs close in on each other and fade. */
  snap: () => void;
  /** A miss: the "?" fades out, then my disc. */
  fade: () => void;
  /** Back to rest at once (leaving Meet). */
  reset: () => void;
};

export function useBumpImpact(): BumpImpactController {
  const wave = useSharedValue(1);
  const squash = useSharedValue(1);
  const orbit = useSharedValue(0);
  const radius = useSharedValue(ORBIT_RADIUS);
  const discs = useSharedValue(0);
  const mark = useSharedValue(0);
  const [controller] = useState<BumpImpactController>(() => ({
    wave,
    squash,
    orbit,
    radius,
    discs,
    mark,
    start(reduced) {
      if (reduced) return;
      wave.set(0);
      wave.set(withTiming(1, { duration: WAVE_MS, easing: easings.standard }));
      squash.set(withSequence(withTiming(SQUASH_SCALE, { duration: 0 }), withSpring(1, springs.popupPop)));
      cancelAnimation(orbit);
      orbit.set(0);
      orbit.set(
        withRepeat(
          withTiming(2 * Math.PI, {
            duration: ORBIT_MS,
            easing: easings.linear,
          }),
          -1,
          false,
        ),
      );
      radius.set(ORBIT_RADIUS);
      mark.set(1);
      discs.set(withTiming(1, { duration: durations.standard, easing: easings.fade }));
    },
    snap() {
      radius.set(
        withTiming(0, {
          duration: durations.standard,
          easing: easings.standard,
        }),
      );
      discs.set(withTiming(0, { duration: durations.standard, easing: easings.fade }, () => cancelAnimation(orbit)));
    },
    fade() {
      mark.set(withTiming(0, { duration: durations.standard, easing: easings.fade }));
      discs.set(
        withDelay(
          durations.standard,
          withTiming(0, { duration: durations.standard, easing: easings.fade }, () => cancelAnimation(orbit)),
        ),
      );
    },
    reset() {
      cancelAnimation(orbit);
      cancelAnimation(squash);
      wave.set(1);
      squash.set(1);
      discs.set(0);
      mark.set(0);
    },
  }));
  return controller;
}

/** The Meet content's squash on impact: put it on the view that wraps the content. */
export function useBumpSquashStyle(controller: BumpImpactController) {
  const { squash } = controller;
  return useAnimatedStyle(() => ({ transform: [{ scale: squash.get() }] }));
}

/**
 * Full-screen, non-interactive layer over the Meet content and under the popups (bump
 * handoff). The shockwave: a flat 2px `accent` ring from the screen centre past the corners,
 * opacity 0.5 to 0 over 450ms. While finding: my monster and a "?" disc (the Ask popup's unknown
 * disc: `primary-container`, 1.5px dashed `on-surface`, "?" in chainMark), 40px each, circling
 * the centre. Hidden from screen readers; the pill and its lines carry the words.
 */
export function BumpImpact({ controller, myFace }: { controller: BumpImpactController; myFace: number }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  // The ring's full size reaches past every corner from the centre.
  const diameter = Math.ceil(Math.hypot(width, height)) + 2 * WAVE_STROKE;
  const { wave, orbit, radius, discs, mark } = controller;

  const waveStyle = useAnimatedStyle(() => {
    const p = wave.get();
    return {
      opacity: p >= 1 ? 0 : WAVE_OPACITY * (1 - p),
      transform: [{ scale: p }],
    };
  });
  const discsStyle = useAnimatedStyle(() => ({ opacity: discs.get() }));
  const meStyle = useAnimatedStyle(() => {
    const a = orbit.get();
    const r = radius.get();
    return {
      transform: [{ translateX: r * Math.cos(a) }, { translateY: r * Math.sin(a) }],
    };
  });
  const markStyle = useAnimatedStyle(() => {
    const a = orbit.get() + Math.PI;
    const r = radius.get();
    return {
      opacity: mark.get(),
      transform: [{ translateX: r * Math.cos(a) }, { translateY: r * Math.sin(a) }],
    };
  });

  return (
    <View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', overflow: 'visible' }]}
    >
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: diameter,
            height: diameter,
            borderRadius: theme.radius.pill,
            borderWidth: WAVE_STROKE,
            borderColor: theme.colors.accent,
          },
          waveStyle,
        ]}
      />
      <Animated.View style={[{ position: 'absolute', width: DISC, height: DISC }, discsStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, meStyle]}>
          <View
            style={{
              width: DISC,
              height: DISC,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Avatar has no 40px size: the 48px face, scaled. */}
            <Avatar face={myFace} size="md" style={{ transform: [{ scale: DISC / avatarSizes.md }] }} />
          </View>
        </Animated.View>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: theme.radius.pill,
              borderWidth: MARK_BORDER,
              borderStyle: 'dashed',
              borderColor: theme.colors.onSurface,
              backgroundColor: theme.colors.primaryContainer,
              alignItems: 'center',
              justifyContent: 'center',
            },
            markStyle,
          ]}
        >
          <Text variant="chainMark" align="center">
            ?
          </Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
