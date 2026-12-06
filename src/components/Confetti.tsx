import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { CONFETTI_MAX_DELAY_MS, confettiAt, confettiPieces, type ConfettiPiece } from './confettiPieces';

/**
 * Confetti for the Connected popup (fix F12): 40 small rounded rectangles and dots in the flat
 * tints sand, sage, moss, tan and blush, and accent (tintMist, tintFog, tintPine, tintTan,
 * tintPeach, accent). They burst up from the centre of the parent, fall with a little drift
 * and spin for durations.confetti (1.6s), fade over the last 0.4s, and then unmount.
 * - Put it first inside the box it bursts from (the highfive): later siblings draw over it.
 * - `startDelay`: ms before the burst (ConnectedPopup: durations.connectedDropDelay, 80).
 * - Reanimated only, on the UI thread: no Skia, no new native module. Positions: confettiAt.
 * - Reduce Motion: renders nothing.
 * - Decorative: hidden from assistive tech, takes no touches. testID "confetti".
 */
export type ConfettiProps = {
  /** @default 0 */
  startDelay?: number;
  /** Layout only. */
  style?: StyleProp<ViewStyle>;
};

export function Confetti({ startDelay = 0, style }: ConfettiProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const [pieces] = useState(() => confettiPieces());
  const [done, setDone] = useState(false);
  const clock = useSharedValue(0); // seconds since the burst
  const life = theme.motion.durations.confetti;
  const span = life + CONFETTI_MAX_DELAY_MS;

  useEffect(() => {
    if (reduceMotion) return undefined;
    clock.set(withDelay(startDelay, withTiming(span / 1000, { duration: span, easing: theme.motion.easings.linear })));
    const t = setTimeout(() => setDone(true), startDelay + span + 100);
    return () => clearTimeout(t);
  }, [clock, reduceMotion, span, startDelay, theme.motion.easings.linear]);

  if (reduceMotion || done) return null;
  return (
    <View
      testID="confetti"
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }, style]}
    >
      {pieces.map((p, i) => (
        <Piece key={i} piece={p} clock={clock} life={life / 1000} color={theme.colors[p.color]} />
      ))}
    </View>
  );
}

function Piece({ piece, clock, life, color }: { piece: ConfettiPiece; clock: SharedValue<number>; life: number; color: string }) {
  const motion = useAnimatedStyle(() => {
    const at = confettiAt(piece, clock.get() - piece.delay / 1000, life);
    return {
      opacity: at.opacity,
      transform: [{ translateX: at.x }, { translateY: at.y }, { rotate: `${at.rotate}deg` }],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: -piece.width / 2,
          top: -piece.height / 2,
          width: piece.width,
          height: piece.height,
          borderRadius: piece.radius,
          backgroundColor: color,
        },
        motion,
      ]}
    />
  );
}
