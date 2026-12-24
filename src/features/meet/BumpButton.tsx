import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { decorativeSvg, focusRing, Icon, icons, StatusText, Text } from '@/components';
import { useLineHeight } from '@/components/useLineHeight';
import { useTheme, type ColorToken } from '@/theme';

import { ARM_MS } from './bumpMachine';
import type { BumpModel } from './useBump';

/** Bump handoff: the pulse is a flat 2px ring, scale 1 to 1.15, one loop every 900ms. */
const PULSE_STROKE = 2;
const PULSE_SCALE = 1.15;
const PULSE_MS = 900;
/** The countdown ring, as CountdownRing (.mf-ring): 20px, r 8, stroke 3, track at 0.14. */
const RING = 20;
const RING_R = 8;
const RING_STROKE = 3;
const RING_TRACK_OPACITY = 0.14;
const RING_C = 2 * Math.PI * RING_R;
/** Reduce Motion: the ring jumps once a second, as CountdownRing does. */
const RING_STEP_MS = 1_000;
/** BumpLine before it is measured: one line (20) and 8px. */
export const BUMP_LINE = 28;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Bump, beside Scan on Meet, as tall as Scan. Hidden where a phone cannot feel a bump.
 *
 * - At rest: an outlined pill, Handshake and "Bump". Label "Bump phones to connect".
 * - Armed: filled `accent`, a 10 s countdown ring (draining; Reduce Motion: a jump each second)
 *   and "Bump now"; a flat 2px `accent` ring pulses around it (none with Reduce Motion). A second
 *   tap puts it down.
 * - Finding: at rest, and it takes no press.
 * The words that go with it stand above the two buttons (BumpLine). It is not a Button: Button has
 * no ring, pulse or filled `accent` look. It plays no haptic of its own; bumpMachine.ts does.
 */
export function BumpButton({ bump }: { bump: BumpModel }) {
  const theme = useTheme();
  const { stage, reduceMotion } = bump;
  const armed = stage === 'armed';
  const finding = stage === 'finding';
  const color: ColorToken = armed ? 'onAccent' : 'onSurface';

  return (
    // Grows only on a line of its own (large text), under Scan.
    <View style={{ flexGrow: 1 }}>
      {armed && !reduceMotion ? <Pulse /> : null}
      <Pressable
        onPress={bump.press}
        onLongPress={armed ? bump.simulate : undefined}
        disabled={finding}
        accessibilityRole="button"
        accessibilityLabel={bump.spokenLabel}
        accessibilityState={{ disabled: finding, busy: finding }}
        style={(state) => [
          {
            minHeight: theme.space[14],
            paddingHorizontal: theme.space[4],
            borderRadius: theme.radius.pill,
            justifyContent: 'center',
            opacity: finding ? theme.state.disabled : state.pressed ? theme.state.pressed : 1,
          },
          armed
            ? { backgroundColor: theme.colors.accent }
            : { boxShadow: `inset 0 0 0 ${theme.stroke.control}px ${theme.colors.onSurface}` },
          focusRing(theme, (state as { focused?: boolean }).focused),
        ]}
      >
        {/* The width of its longest words, whatever it says now: Scan beside it never moves. */}
        <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ opacity: 0, paddingLeft: theme.icon.size.md + theme.space[2] }}>
          <Text variant="bodyStrong">{bump.widestLabel}</Text>
        </View>
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space[2] }]}>
          {armed ? <ArmRing color={color} reduceMotion={reduceMotion} /> : <Icon icon={icons.bump} />}
          <Text variant="bodyStrong" color={color}>
            {bump.label}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * What to do while it is armed, and why nothing came of it: one line over Scan and Bump, in room
 * that is always kept, so that nothing moves. `roomy` false (large text): it takes its room when it
 * has something to say.
 */
export function BumpLine({ line, roomy }: { line: string | null; roomy: boolean }) {
  const theme = useTheme();
  const height = useLineHeight('bodySmall');
  return (
    <View style={{ minHeight: roomy ? height : 0, justifyContent: 'flex-end', marginBottom: theme.space[2] }}>
      <StatusText variant="bodySmall" align="center">
        {line}
      </StatusText>
    </View>
  );
}

/** The 2px `accent` ring that pulses around the armed pill. */
function Pulse() {
  const theme = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(
      withRepeat(
        withTiming(1, {
          duration: PULSE_MS,
          easing: theme.motion.easings.standard,
        }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(p);
  }, [p, theme.motion.easings.standard]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - p.get(),
    transform: [{ scale: 1 + (PULSE_SCALE - 1) * p.get() }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: theme.radius.pill,
          borderWidth: PULSE_STROKE,
          borderColor: theme.colors.accent,
        },
        style,
      ]}
    />
  );
}

/** The armed pill's 10 s countdown, drawn like CountdownRing in the pill's label colour. */
function ArmRing({ color, reduceMotion }: { color: ColorToken; reduceMotion: boolean }) {
  const theme = useTheme();
  const progress = useSharedValue(1);
  useEffect(() => {
    progress.set(1);
    if (!reduceMotion) {
      progress.set(
        withTiming(0, {
          duration: ARM_MS,
          easing: theme.motion.easings.linear,
        }),
      );
      return () => cancelAnimation(progress);
    }
    const start = Date.now();
    const id = setInterval(() => {
      progress.set(Math.max(0, 1 - (Date.now() - start) / ARM_MS));
    }, RING_STEP_MS);
    return () => clearInterval(id);
  }, [progress, reduceMotion, theme.motion.easings.linear]);
  const animatedProps = useAnimatedProps(() => ({
    strokeDasharray: [RING_C * progress.get(), RING_C],
  }));
  const c = RING / 2;
  return (
    <View
      style={{
        width: theme.icon.size.md,
        height: theme.icon.size.md,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} fill="none" {...decorativeSvg}>
        <Circle
          cx={c}
          cy={c}
          r={RING_R}
          stroke={theme.colors[color]}
          strokeWidth={RING_STROKE}
          opacity={RING_TRACK_OPACITY}
        />
        <AnimatedCircle
          cx={c}
          cy={c}
          r={RING_R}
          stroke={theme.colors[color]}
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          transform={`rotate(-90 ${c} ${c})`}
          animatedProps={animatedProps}
        />
      </Svg>
    </View>
  );
}
