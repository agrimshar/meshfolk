import { useEffect, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { useReducedMotion, useTheme, type TextVariant } from '@/theme';

import { avatarSizes, type AvatarSize } from './Avatar';
import { CardGround, useQuietFill } from './ground';
import { useLineHeight } from './useLineHeight';

/**
 * The shape of what is about to arrive, while it loads for the first time. Put the shapes in
 * one <Skeleton>, in the places the real things will have, so nothing jumps when they come:
 *
 *   <Skeleton label="Loading your people">
 *     <SkeletonRow /><SkeletonRow /><SkeletonRow />
 *   </Skeleton>
 *
 * - Nothing shows for the first 200ms, so data that is already on the phone never blinks.
 * - One slow pulse for the whole group (1.8s, opacity 1 to 0.55, on the UI thread). Still
 *   under Reduce Motion.
 * - Screen readers hear `label` once (role progressbar, busy); the shapes are hidden.
 * - Fill: the quiet fill of what it sits on (ground.tsx).
 * Use it for a load of a known shape. Refreshing what is on screen shows nothing.
 *
 * Shapes: SkeletonLine (one line of a text style, at the person's text size), SkeletonCircle (a
 * face), SkeletonRow (as PersonRow), SkeletonCard (as RequestCard, or your own children),
 * SkeletonProfile (a person's page: face, name, line, tags, card).
 */
export type SkeletonProps = {
  /** "Loading your people" */
  label: string;
  children: ReactNode;
  /** Layout only. */
  style?: StyleProp<ViewStyle>;
};

const PULSE_LOW = 0.55;

export function Skeleton({ label, children, style }: SkeletonProps) {
  const { durations, easings } = useTheme().motion;
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    shown.set(withDelay(durations.skeletonDelay, withTiming(1, { duration: durations.standard, easing: easings.fade })));
  }, [shown, durations, easings]);
  useEffect(() => {
    if (reduced) {
      pulse.set(1);
      return undefined;
    }
    const half = { duration: durations.skeletonPulse / 2, easing: easings.fade };
    pulse.set(withDelay(durations.skeletonDelay, withRepeat(withSequence(withTiming(PULSE_LOW, half), withTiming(1, half)), -1)));
    return () => cancelAnimation(pulse);
  }, [reduced, pulse, durations, easings]);

  const animated = useAnimatedStyle(() => ({ opacity: shown.get() * pulse.get() }));
  return (
    <View accessible role="progressbar" aria-label={label} aria-busy style={style}>
      <Animated.View aria-hidden importantForAccessibility="no-hide-descendants" style={animated}>
        {children}
      </Animated.View>
    </View>
  );
}

function useFill() {
  return useTheme().colors[useQuietFill()];
}

/** One line of text to come: as tall as a line of `variant`, the bar 60% of that. */
export function SkeletonLine({ variant = 'body', width = '100%' }: { variant?: TextVariant; width?: number | `${number}%` }) {
  const { radius } = useTheme();
  const height = useLineHeight(variant);
  const fill = useFill();
  return (
    <View style={{ height, width, maxWidth: '100%', justifyContent: 'center' }}>
      <View style={{ height: Math.round(height * 0.6), borderRadius: radius.pill, backgroundColor: fill }} />
    </View>
  );
}

/** A face to come. */
export function SkeletonCircle({ size = 'md' }: { size?: AvatarSize }) {
  const { radius } = useTheme();
  const fill = useFill();
  return <View style={{ width: avatarSizes[size], height: avatarSizes[size], flexShrink: 0, borderRadius: radius.pill, backgroundColor: fill }} />;
}

/** PersonRow's shape: a face, a name, a line. 72 tall. */
export function SkeletonRow() {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 72, paddingVertical: space[3] }}>
      <SkeletonCircle />
      <View style={{ flex: 1 }}>
        <SkeletonLine variant="bodyStrong" width="38%" />
        <SkeletonLine variant="bodySmall" width="72%" />
      </View>
    </View>
  );
}

/** A card to come: a row and two lines, or the shapes you give it. */
export function SkeletonCard({ children }: { children?: ReactNode }) {
  const { colors, radius, space } = useTheme();
  return (
    <View style={{ paddingHorizontal: space[6], paddingVertical: space[4], borderRadius: radius.lg, backgroundColor: colors.surfaceContainer }}>
      <CardGround>
        {children ?? (
          <>
            <SkeletonRow />
            <SkeletonLine />
            <SkeletonLine width="64%" />
          </>
        )}
      </CardGround>
    </View>
  );
}

/** A person's page to come, under the paper band. */
export function SkeletonProfile() {
  const { colors, radius, space } = useTheme();
  return (
    <View style={{ gap: space[6] }}>
      <View style={{ alignItems: 'center' }}>
        {/* The ring round a face on the paper band. */}
        <View style={{ padding: 5, borderRadius: radius.pill, backgroundColor: colors.surface }}>
          <SkeletonCircle size="hero" />
        </View>
      </View>
      <View style={{ marginHorizontal: space[2] }}>
        <SkeletonLine variant="profileName" width={120} />
        <SkeletonLine variant="bodySmall" width={168} />
        <View style={{ flexDirection: 'row', gap: space[2], marginTop: space[4] }}>
          <Chip width={112} />
          <Chip width={84} />
          <Chip width={64} />
        </View>
      </View>
      <View style={{ marginHorizontal: space[2] }}>
        <SkeletonCard>
          <SkeletonLine />
          <SkeletonLine width="56%" />
        </SkeletonCard>
      </View>
    </View>
  );
}

function Chip({ width }: { width: number }) {
  const { radius } = useTheme();
  const fill = useFill();
  return <View style={{ width, height: 36, borderRadius: radius.pill, backgroundColor: fill }} />;
}
