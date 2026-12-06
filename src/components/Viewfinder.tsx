import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';
import { overlayPath, type ViewfinderHole } from './viewfinderPath';

/**
 * The scan target over a full-screen camera (16-Scan, 48-ScanExpired; fix F11).
 * - Lay it over the camera, filling the same box: `width` and `height` are that box, `hole`
 *   the clear square (src/features/meet/scanLayout.ts places it).
 * - Outside the hole: a flat veil, `cameraOverlay` (rgba(0,0,0,0.55)), one SVG path with the
 *   hole cut out (overlayPath, fillRule evenodd). No gradient.
 * - Four Cream (`onCamera`) corner brackets on the hole's edge: 4px stroke, round caps, a
 *   radius-24 turn and 28px straight on each side (the frame's corner shape).
 * - `read`: a code was read. The brackets move 8px in and turn `accent` over 150ms
 *   (durations.scanRead); back when `read` turns false. Reduce Motion: no move, a 120ms fade.
 * - `children` sit in the hole, clipped to radius 24 (Scan: the scrim and spinner while a
 *   code is used).
 * - The hole has role image, label "Camera view. Scan a code". The veil and brackets are
 *   decorative and take no touches.
 *
 * Used by: 16-Scan, 48-ScanExpired.
 */
export type ViewfinderProps = {
  width: number;
  height: number;
  hole: ViewfinderHole;
  /** @default false */
  read?: boolean;
  children?: ReactNode;
};

/** One bracket in its own 56px box. The stroke's centre line is 2px in, so it lies on the hole's edge. */
const BOX = 56;
const EDGE = 2;
const BRACKET = 'M2,54 V26 A24,24 0 0 1 26,2 H54';
const STROKE = 4;
/** How far the brackets move in on a read. */
const READ_MOVE = 8;

export function Viewfinder({ width, height, hole, read = false, children }: ViewfinderProps): ReactNode {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(read ? 1 : 0);

  useEffect(() => {
    progress.set(
      withTiming(read ? 1 : 0, {
        duration: reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.scanRead,
        easing: theme.motion.easings.standard,
      }),
    );
  }, [progress, read, reduceMotion, theme.motion]);

  const far = hole.side - (BOX - EDGE);
  // [left, top, direction in x, direction in y] for top-left, top-right, bottom-right, bottom-left.
  const corners: [number, number, 1 | -1, 1 | -1][] = [
    [hole.x - EDGE, hole.y - EDGE, 1, 1],
    [hole.x + far, hole.y - EDGE, -1, 1],
    [hole.x + far, hole.y + far, -1, -1],
    [hole.x - EDGE, hole.y + far, 1, -1],
  ];

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Svg
        width={width}
        height={height}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        {...decorativeSvg}
      >
        <Path d={overlayPath(width, height, hole, theme.radius.lg)} fill={theme.colors.cameraOverlay} fillRule="evenodd" />
      </Svg>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel="Camera view. Scan a code"
        style={{
          position: 'absolute',
          left: hole.x,
          top: hole.y,
          width: hole.side,
          height: hole.side,
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
        }}
      >
        {children}
      </View>
      {corners.map(([left, top, dx, dy], i) => (
        <Bracket key={i} turn={i * 90} left={left} top={top} dx={dx} dy={dy} progress={progress} still={reduceMotion} />
      ))}
    </View>
  );
}

function Bracket({
  turn,
  left,
  top,
  dx,
  dy,
  progress,
  still,
}: {
  turn: number;
  left: number;
  top: number;
  dx: 1 | -1;
  dy: 1 | -1;
  progress: SharedValue<number>;
  still: boolean;
}) {
  const theme = useTheme();
  const move = useAnimatedStyle(() => {
    const k = still ? 0 : READ_MOVE * progress.get();
    return { transform: [{ translateX: dx * k }, { translateY: dy * k }] };
  });
  const accent = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const stroke = (color: string) => (
    <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`} fill="none" {...decorativeSvg}>
      <Path d={BRACKET} stroke={color} strokeWidth={STROKE} strokeLinecap="round" fill="none" />
    </Svg>
  );
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left, top, width: BOX, height: BOX }, move]}>
      <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${turn}deg` }] }]}>
        {stroke(theme.colors.onCamera)}
        <Animated.View style={[StyleSheet.absoluteFill, accent]}>{stroke(theme.colors.accent)}</Animated.View>
      </View>
    </Animated.View>
  );
}
