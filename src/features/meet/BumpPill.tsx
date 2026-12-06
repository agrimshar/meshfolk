import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Button, decorativeSvg, focusRing, Icon, icons, Text } from '@/components';
import { useTheme, type ColorToken } from '@/theme';

import { ARM_MS } from './bump';
import type { BumpModel } from './useBump';

// decided: the pill sits 16px (space-4) under Scan; its lines 12px (space-3) under the pill.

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
/** Disabled, as Button. */
const DISABLED_OPACITY = 0.38;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * The Bump pill on Meet, under Scan, centred (bump handoff). Hidden when Bump is not available.
 *
 * - Idle: an outlined pill (as Button `outline`, size sm: 48px, 1.5px inset `on-surface` ring),
 *   Handshake (24px, 1.75 stroke) + "Bump". Label "Bump phones to connect".
 * - Armed: filled `accent`, a 10 s countdown ring (draining linearly; Reduce Motion: a jump
 *   each second) + "Bump now"; a flat 2px `accent` ring pulses around it (scale 1 to 1.15,
 *   900ms loop; none with Reduce Motion); the caption "Hold your phone and fist-bump theirs."
 *   A second tap cancels.
 * - Finding: the idle look, disabled.
 * - Miss: the idle pill, at rest (no swing: the owner's decision of 6 December 2026, in place
 *   of the handoff's three sideways swings); the line "No match this time." with "Try again"
 *   and "Scan" (`text` buttons). Every unmatched bump looks like this, whatever the cause.
 * - Limited: the line "Too many bumps. Scan their code for now." with "Scan".
 * The pill is not a Button: Button has no filled `accent` look, ring or pulse. It plays no
 * haptic of its own; useBump plays them.
 */
export function BumpPill({ bump }: { bump: BumpModel }) {
  const theme = useTheme();
  const { stage, copy, reduceMotion } = bump;
  const armed = stage === 'armed';
  const finding = stage === 'finding';
  const armedFg: ColorToken = theme.scheme === 'dark' ? 'surface' : 'onAccent';

  return (
    <View style={{ marginTop: theme.space[4], alignItems: 'center' }}>
      <View>
        {armed && !reduceMotion ? <Pulse /> : null}
        <Pressable
          onPress={bump.press}
          onLongPress={armed ? bump.simFire : undefined}
          disabled={finding}
          accessibilityRole="button"
          accessibilityLabel={armed ? copy.armed : copy.pillLabel}
          accessibilityState={{ disabled: finding, busy: finding }}
          style={(state) => [
            { borderRadius: theme.radius.pill },
            focusRing(theme, (state as { focused?: boolean }).focused),
            { opacity: finding ? DISABLED_OPACITY : state.pressed ? 0.85 : 1 },
          ]}
        >
          <View
            style={[
              {
                height: theme.space[12],
                paddingHorizontal: theme.space[4],
                borderRadius: theme.radius.pill,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[2],
              },
              armed
                ? { backgroundColor: theme.colors.accent }
                : { boxShadow: `inset 0 0 0 1.5px ${theme.colors.onSurface}` },
            ]}
          >
            {armed ? <ArmRing color={armedFg} reduceMotion={reduceMotion} /> : <Icon icon={icons.bump} />}
            <Text variant="label" color={armed ? armedFg : 'onSurface'} numberOfLines={1}>
              {armed ? copy.armed : copy.pill}
            </Text>
          </View>
        </Pressable>
      </View>

      {armed ? (
        <Text variant="bodySmall" color="onSurfaceVariant" align="center" style={{ marginTop: theme.space[3] }}>
          {copy.armedCaption}
        </Text>
      ) : null}
      {stage === 'miss' || stage === 'limited' ? (
        <View style={{ marginTop: theme.space[3], alignItems: 'center' }}>
          <Text
            variant="bodySmall"
            color="onSurfaceVariant"
            align="center"
            // The miss is announced by useBump ("No match this time"); the limit line by itself.
            accessibilityLiveRegion={stage === 'limited' ? 'polite' : undefined}
          >
            {stage === 'miss' ? copy.miss : copy.limited}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'center',
              gap: theme.space[2],
            }}
          >
            {stage === 'miss' ? (
              <Button label={copy.tryAgain} variant="text" size="sm" onPress={bump.tryAgain} />
            ) : null}
            <Button label={copy.scan} variant="text" size="sm" onPress={bump.scan} />
          </View>
        </View>
      ) : null}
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
