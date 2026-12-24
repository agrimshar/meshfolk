import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import type { IdleClock } from './idle';

/** How far the glow container reaches outside the face, on every side: room for the halos to fade to nothing. */
export const REACH = 30;
/**
 * How far the glow shows outside the face (the last pixels of the container are almost
 * clear). A static marker view of this reach carries testID `network-me-glow`, and the
 * tour's cut-out round You uses the same number (DRAWN_OUTSIDE.networkMe in
 * src/features/tour/model.ts): change both together.
 */
export const DRAWN = 24;

/** Halo circle: radius, and the distance of its centre from the face's centre. */
const HALO_R = 62;
const HALO_OFFSET = 8;
/** Start directions of the two halo circles (degrees, SVG axes: 0 is right, negative is up). */
const HALO_A_ANGLE = -40;
const HALO_B_ANGLE = 150;
/** Seconds for one turn. */
const RING_S = 6;
const HALO_A_S = 9;
const HALO_B_S = 14;
/** The halos' wrapper breathes between this opacity and 1, 2.6 s each way. */
const BREATHE_FLOOR = 0.75;
const BREATHE_S = 2.6;
/**
 * Peak opacity of each halo. Light needs more: a glow on cream paper is a soft tint, on
 * Olive night it is light.
 */
const HALO_A_PEAK = { light: 0.8, dark: 0.5 };
const HALO_B_PEAK = { light: 0.9, dark: 0.4 };
/** The halo holds its peak to PLATEAU of its radius (just past the disc on its near side), then eases to nothing. */
const PLATEAU = 0.58;
const SHOULDER = 0.8;
const SHOULDER_PART = 0.35;
/** The disc that hides the halos behind the face: face radius (40) plus a 4px page-colour ring. */
const DISC_R = 44;
const RING_R = 45.5;
const RING_WIDTH = 3;

/**
 * The glow round your face at the heart of the Network bloom: a crisp ring whose colour
 * runs primary, accent, then pine (light) or slate (dark), turning slowly, over two soft
 * halos that drift round the face and breathe. It tells you the face is a control (a tap
 * opens Your profile) and looks alive, never busy.
 *
 * - `size`: the face's diameter (avatarSizes.me, 80). `idle`: the clock of the map (idle.ts).
 *   It turns and breathes with the rest of the map and comes to rest with it, a few seconds after
 *   the last touch: rotations stay where they are, breathing returns to 1.
 * - One static container, `size + 2 * REACH` square (REACH 30), absolute, REACH up and left
 *   of its parent's top-left corner (put it in a zero-size view on the face's corner),
 *   `pointerEvents` none, hidden from screen readers. It never rotates and never resizes;
 *   let its parents not clip. Inside it a static, empty marker view, `size + 2 * DRAWN`
 *   square (DRAWN 24), testID `network-me-glow`: what the tour and its test measure.
 * - Back to front: halo A (tintPine, 80% light / 50% dark, circle r 62 centred 8px from the
 *   face's centre, clockwise, 9 s a turn), halo B (tintPeach, 90% / 40%, the opposite side,
 *   counter-clockwise, 14 s), both inside one wrapper that breathes 0.75 to 1 over 2.6 s each
 *   way; a static disc (r 44, colors.surface: the 4px page-colour ring round the face); the
 *   ring (r 45.5, 3px, clockwise, 6 s a turn). So the glow is widest (26px) where a halo
 *   leans out and thinnest (10px) on its far side, and the two colours drift past each other.
 * - Radial gradient: the peak opacity to 58% of the radius, 35% of it at 80%, zero at the
 *   edge: no hard edge.
 * - Motion: Reanimated on the UI thread; each rotating view holds a static drawing, so a
 *   frame is a transform. No SVG prop is animated.
 */
export function GlowRing({ size, idle }: { size: number; idle: IdleClock }) {
  const { colors, scheme } = useTheme();
  const id = useId().replace(/:/g, '');
  const box = size + REACH * 2;
  const c = box / 2;

  const { seconds, energy } = idle;
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${(seconds.get() / RING_S) * 360}deg` }] }));
  const haloAStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${(seconds.get() / HALO_A_S) * 360}deg` }] }));
  const haloBStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${(-seconds.get() / HALO_B_S) * 360}deg` }] }));
  const breatheStyle = useAnimatedStyle(() => ({
    opacity: 1 - (1 - BREATHE_FLOOR) * energy.get() * (0.5 - 0.5 * Math.cos((Math.PI * seconds.get()) / BREATHE_S)),
  }));

  const peakA = HALO_A_PEAK[scheme];
  const peakB = HALO_B_PEAK[scheme];
  const dir = (deg: number) => ({
    x: c + HALO_OFFSET * Math.cos((deg * Math.PI) / 180),
    y: c + HALO_OFFSET * Math.sin((deg * Math.PI) / 180),
  });
  const a = dir(HALO_A_ANGLE);
  const b = dir(HALO_B_ANGLE);
  const ringEnd = scheme === 'dark' ? colors.tintSlate : colors.tintPine;

  const halo = (gid: string, at: { x: number; y: number }, color: string, peak: number) => (
    <Svg width={box} height={box} {...decorativeSvg}>
      <Defs>
        <RadialGradient id={gid} cx={at.x} cy={at.y} r={HALO_R} gradientUnits="userSpaceOnUse">
          <Stop offset={0} stopColor={color} stopOpacity={peak} />
          <Stop offset={PLATEAU} stopColor={color} stopOpacity={peak} />
          <Stop offset={SHOULDER} stopColor={color} stopOpacity={peak * SHOULDER_PART} />
          <Stop offset={1} stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={at.x} cy={at.y} r={HALO_R} fill={`url(#${gid})`} />
    </Svg>
  );

  return (
    <View style={[styles.box, { width: box, height: box, left: -REACH, top: -REACH }]} {...decorativeSvg}>
      <View
        testID="network-me-glow"
        style={[styles.box, { left: REACH - DRAWN, top: REACH - DRAWN, width: size + DRAWN * 2, height: size + DRAWN * 2 }]}
      />
      <Animated.View style={[styles.fill, breatheStyle]}>
        <Animated.View style={[styles.fill, haloAStyle]}>{halo(`${id}a`, a, colors.tintPine, peakA)}</Animated.View>
        <Animated.View style={[styles.fill, haloBStyle]}>{halo(`${id}b`, b, colors.tintPeach, peakB)}</Animated.View>
      </Animated.View>
      <Svg width={box} height={box} style={styles.fill} {...decorativeSvg}>
        <Circle cx={c} cy={c} r={DISC_R} fill={colors.surface} />
      </Svg>
      <Animated.View style={[styles.fill, ringStyle]}>
        <Svg width={box} height={box} {...decorativeSvg}>
          <Defs>
            <LinearGradient
              id={`${id}r`}
              gradientUnits="userSpaceOnUse"
              x1={c - RING_R - RING_WIDTH / 2}
              y1={c}
              x2={c + RING_R + RING_WIDTH / 2}
              y2={c}
            >
              <Stop offset={0} stopColor={colors.primary} />
              <Stop offset={0.5} stopColor={colors.accent} />
              <Stop offset={1} stopColor={ringEnd} />
            </LinearGradient>
          </Defs>
          <Circle cx={c} cy={c} r={RING_R} stroke={`url(#${id}r)`} strokeWidth={RING_WIDTH} fill="none" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', pointerEvents: 'none' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
});
