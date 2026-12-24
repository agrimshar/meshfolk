import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { moveTiming, useReducedMotion, useTheme } from '@/theme';

import { decorativeSvg } from './decorative';
import { threadThrough, type Point, type Stroke } from './hand/geometry';
import { Text } from './Text';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * How far along a short walk of steps is (onboarding): the thread through one bead per step.
 * Behind and at this step the bead is full and the thread is drawn; ahead the bead is open and
 * the thread is dotted. Two to six steps. A step forward draws the thread to the next bead in
 * 480ms, a step back takes it up again; with Reduce Motion it fades.
 *
 * As wide as its place, 20 tall, `accent`. `text` adds "Step 1 of 3" under it (<Text
 * variant="caption" color="onSurfaceVariant">); leave it off where the header says it already.
 * Screen readers: role progressbar, "Step 1 of 3".
 */
export type ProgressProps = {
  /** From 1. */
  step: number;
  of: number;
  /** @default false */
  text?: boolean;
};

const HEIGHT = 20;
const BEAD = 5;

export function Progress({ step, of, text = false }: ProgressProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const words = `Step ${step} of ${of}`;

  /** Gaps drawn so far: 0 at the first bead. */
  const at = useSharedValue(step - 1);
  useEffect(() => {
    at.set(withTiming(step - 1, moveTiming('progress', reduced)));
  }, [at, step, reduced]);

  const { beads, gaps } = useMemo(() => {
    const inset = BEAD + 1;
    const points: Point[] = Array.from({ length: of }, (_, i) => [inset + ((width - 2 * inset) * i) / Math.max(1, of - 1), HEIGHT / 2] as const);
    return { beads: points, gaps: width > 0 ? threadThrough(points, `steps${of}`) : [] };
  }, [width, of]);

  return (
    <View accessible role="progressbar" aria-label={words} aria-valuemin={1} aria-valuemax={of} aria-valuenow={step} aria-valuetext={words}>
      <View style={{ height: HEIGHT }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} {...decorativeSvg}>
            {gaps.map((gap, i) => (
              <Gap key={i} index={i} gap={gap} at={at} reduced={reduced} />
            ))}
            {beads.map(([x, y], i) => (
              <Bead key={i} index={i} x={x} y={y} at={at} />
            ))}
          </Svg>
        ) : null}
      </View>
      {text ? (
        <Text variant="caption" color="onSurfaceVariant" tabular style={{ marginTop: theme.space[1] }}>
          {words}
        </Text>
      ) : null}
    </View>
  );
}

function Gap({ index, gap, at, reduced }: { index: number; gap: Stroke; at: SharedValue<number>; reduced: boolean }) {
  const { colors, stroke } = useTheme();
  const { d, length } = gap;
  const line = { d, fill: 'none', stroke: colors.accent, strokeWidth: stroke.selected, strokeLinecap: 'round' } as const;
  const drawn = useAnimatedProps(() => {
    const p = Math.min(1, Math.max(0, at.get() - index));
    return { strokeDashoffset: reduced ? 0 : length * (1 - p), opacity: reduced ? p : Math.min(1, p * 8) };
  });
  return (
    <>
      <Path {...line} strokeDasharray={DOTS} opacity={0.6} />
      <AnimatedPath {...line} strokeDasharray={[length, length]} animatedProps={drawn} />
    </>
  );
}

/** Round caps make each short dash a dot. */
const DOTS = [0.5, 6];

function Bead({ index, x, y, at }: { index: number; x: number; y: number; at: SharedValue<number> }) {
  const { colors, stroke } = useTheme();
  // Full once the thread is there: over the last fifth of the way.
  const full = useAnimatedProps(() => ({ opacity: Math.min(1, Math.max(0, (at.get() - index) * 5 + 1)) }));
  return (
    <>
      <Circle cx={x} cy={y} r={BEAD - stroke.control / 2} fill={colors.primaryContainer} stroke={colors.accent} strokeWidth={stroke.control} />
      <AnimatedCircle cx={x} cy={y} r={BEAD} fill={colors.accent} animatedProps={full} />
    </>
  );
}
