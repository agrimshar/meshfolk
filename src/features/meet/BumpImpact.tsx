import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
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

import { Avatar, Text } from '@/components';
import { durations, easings, springs, useTheme } from '@/theme';

/** Bump handoff: the shockwave ring grows past the screen's edges over 450ms, opacity 0.5 to 0. */
const WAVE_MS = 450;
const WAVE_OPACITY = 0.5;
/** Bump handoff: the ring is a flat 2px line. */
const WAVE_STROKE = 2;
/** Bump handoff: the Meet content takes the hit, scale 0.97 back to 1 on a spring. */
const SQUASH_SCALE = 0.97;
/** My avatar and the "?" disc. The handoff draws 40px; the code is larger now, and so are they. */
const DISC = 48;
/** decided: the discs' centres sit this far from the middle (8px apart at the closest). */
const ORBIT_RADIUS = 28;
/** The plate they circle on: over the code's squares alone they could not be seen. */
const PLATE = 128;
/** decided: one full turn of the two discs. */
const ORBIT_MS = 1_400;
/** The "?" disc border, as the Ask popup's unknown disc (IntroChain). */
const MARK_BORDER = 1.5;

/**
 * The shared values behind the bump's impact and the finding discs, and the three moves the
 * state machine (bumpMachine.ts) plays on them. Every move runs on the UI thread; calling one from the
 * sensor callback costs no render.
 */
export type BumpImpactController = {
  wave: SharedValue<number>;
  squash: SharedValue<number>;
  orbit: SharedValue<number>;
  radius: SharedValue<number>;
  discs: SharedValue<number>;
  mark: SharedValue<number>;
  /** Reduce Motion: start() plays nothing. */
  setReduced: (reduced: boolean) => void;
  /** The impact: the shockwave, the squash, and the discs start to circle. */
  start: () => void;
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
  const still = useSharedValue(false);
  const [controller] = useState<BumpImpactController>(() => ({
    wave,
    squash,
    orbit,
    radius,
    discs,
    mark,
    setReduced(reduced) {
      still.set(reduced);
    },
    start() {
      if (still.get()) return;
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
 * Full-screen, non-interactive layer over the Meet content and under the popups (bump handoff). The
 * shockwave: a flat 2px `accent` ring from the screen centre past the corners, opacity 0.5 to 0 over
 * 450ms. Hidden from screen readers; the button and its line carry the words.
 */
export function BumpImpact({ controller }: { controller: BumpImpactController }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  // The ring's full size reaches past every corner from the centre.
  const diameter = Math.ceil(Math.hypot(width, height)) + 2 * WAVE_STROKE;
  const { wave } = controller;
  const waveStyle = useAnimatedStyle(() => {
    const p = wave.get();
    return {
      opacity: p >= 1 ? 0 : WAVE_OPACITY * (1 - p),
      transform: [{ scale: p }],
    };
  });
  return (
    <View {...unseen} style={[StyleSheet.absoluteFill, styles.centre]}>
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
    </View>
  );
}

/**
 * While it looks for the other phone: my monster and a "?" disc (the Ask popup's unknown disc:
 * `primary-container`, 1.5px dashed `on-surface`, "?" in chainMark) circle each other on a round
 * plate in the middle of my code. LiveCode lays it over the code. A match closes them in on each
 * other; a miss fades the "?" first.
 */
export function BumpFinding({ controller, myFace }: { controller: BumpImpactController; myFace: number }) {
  const theme = useTheme();
  const { orbit, radius, discs, mark } = controller;
  const plateStyle = useAnimatedStyle(() => ({ opacity: discs.get(), transform: [{ scale: 0.9 + 0.1 * discs.get() }] }));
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
  const disc: ViewStyle = { position: 'absolute', width: DISC, height: DISC, alignItems: 'center', justifyContent: 'center' };
  return (
    <View {...unseen} style={[StyleSheet.absoluteFill, styles.centre]}>
      <Animated.View
        style={[
          styles.centre,
          {
            width: PLATE,
            height: PLATE,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.surface,
            boxShadow: `inset 0 0 0 ${theme.stroke.control}px ${theme.colors.onSurface}`,
          },
          plateStyle,
        ]}
      >
        <Animated.View style={[disc, meStyle]}>
          <Avatar face={myFace} size="md" />
        </Animated.View>
        <Animated.View
          style={[
            disc,
            {
              borderRadius: theme.radius.pill,
              borderWidth: MARK_BORDER,
              borderStyle: 'dashed',
              borderColor: theme.colors.onSurface,
              backgroundColor: theme.colors.primaryContainer,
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

/** Decoration: no touches, no words. */
const unseen = {
  pointerEvents: 'none',
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

const styles = StyleSheet.create({ centre: { alignItems: 'center', justifyContent: 'center' } });
