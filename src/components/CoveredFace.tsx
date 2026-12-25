import { useEffect, useId, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { useReducedMotion, useTheme } from '@/theme';

import { Avatar, avatarSizes } from './Avatar';
import { decorativeSvg } from './decorative';
import { closedCurve } from './network-graph/geometry';

/**
 * Someone I may not see yet: a round paper flap over a face, with the plain shape of a monster
 * drawn on it. No colour, no ears, nothing that hints at who it is; it is the same for everybody.
 *
 * - without `face`: covered. Who it is, is not known here, nor to the phone.
 * - with `face`: the flap lifts by itself after `openDelay` ms, once, folds up over the top of the
 *   face and is gone, and the face stays. It rises flapRise(size) over the face: leave that room.
 *   With Reduce Motion the face is simply there.
 *
 * Decorative: the words beside it say who it is, or that it is someone.
 */
export type CoveredFaceProps = {
  /** @default 'lg' */
  size?: 'md' | 'chain' | 'lg' | 'hero';
  /** Who is under the flap: it opens. */
  face?: number;
  /** @default 0 */
  openDelay?: number;
};

/** The fold: this far down the disc. The strip above it stays on the face. */
const HINGE = 0.15;
/** Degrees from closed. Past 90 we see the back; here it is folded up, out of the way. */
const OPEN = 138;
/** Seen from this many times its size away: the edge that comes towards us grows a little. */
const DISTANCE = 5;

/** How far the flap reaches over the top of the face while it opens. */
export function flapRise(size: keyof typeof avatarSizes): number {
  return Math.ceil(avatarSizes[size] * 0.62);
}

export function CoveredFace({ size = 'lg', face, openDelay = 0 }: CoveredFaceProps) {
  const { easings, durations } = useTheme().motion;
  const reduced = useReducedMotion();
  const px = avatarSizes[size];
  const opens = face !== undefined;
  const angle = useSharedValue(0);
  const paper = useSharedValue(1);
  useEffect(() => {
    if (!opens || reduced) return;
    angle.set(withDelay(openDelay, withTiming(OPEN, { duration: durations.progress, easing: easings.emphasized })));
    paper.set(withDelay(openDelay + durations.progress, withTiming(0, { duration: durations.standard, easing: easings.fade })));
  }, [opens, reduced, angle, paper, openDelay, durations, easings]);

  const flap = useAnimatedStyle(() => ({
    transform: [{ perspective: px * DISTANCE }, { rotateX: `${angle.get()}deg` }],
  }));
  const fade = useAnimatedStyle(() => ({ opacity: paper.get() }));

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: px, height: px }}>
      {opens ? <Avatar face={face} size={size} /> : null}
      {opens && reduced ? null : (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
          <Strip px={px} />
          <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `50% ${HINGE * 100}% 0` }, flap]}>
            <Side angle={angle} back={false}>
              <Front px={px} />
            </Side>
            {opens ? (
              <Side angle={angle} back>
                <Back px={px} />
              </Side>
            ) : null}
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

/** One side of the paper: the front until the flap stands upright, then the back. */
function Side({ angle, back, children }: { angle: SharedValue<number>; back: boolean; children: ReactNode }) {
  const shown = useAnimatedStyle(() => ({ opacity: angle.get() > 90 === back ? 1 : 0 }));
  return <Animated.View style={[StyleSheet.absoluteFill, shown]}>{children}</Animated.View>;
}

/** Drawn in a 96px disc, as the faces are; the circle leaves room for the line round it. */
const VIEW = '0 0 96 96';
const [R, FOLD] = [47, 96 * HINGE];
const HALF_FOLD = Math.sqrt(R ** 2 - (48 - FOLD) ** 2);
const [FROM, TO] = [`${(48 - HALF_FOLD).toFixed(1)} ${FOLD}`, `${(48 + HALF_FOLD).toFixed(1)} ${FOLD}`];
const FLAP = `M${FROM}A${R} ${R} 0 1 0 ${TO}`;
const STRIP = `M${FROM}A${R} ${R} 0 0 1 ${TO}`;
const CREASE = `M${FROM}L${TO}`;

/** The body every monster has, with its fur and without its ears. */
const MONSTER = (() => {
  const tufts = 34;
  const points: number[] = [];
  for (let i = 0; i < tufts * 2; i++) {
    const angle = (i / (tufts * 2)) * Math.PI * 2;
    const reach = i % 2 ? 1 : 0.965;
    points.push(48 + 36 * reach * Math.cos(angle), 67 + 39 * reach * Math.sin(angle));
  }
  return closedCurve(points);
})();
const HATCH = 'M17 80L48 57M20 87L61 57M28 90L71 59M38 92L78 63M50 92L81 70M62 92L80 79';
const BACK_HATCH = 'M8 38L34 19M6 50L50 18M7 61L66 18M12 69L76 22M18 76L84 28M25 82L89 36M35 86L90 47';

const PENCIL = { fill: 'none', strokeWidth: 1.2, strokeLinecap: 'round', opacity: 0.4 } as const;

/** A piece of the disc: `d` is its edge, open at the crease. */
function Paper({ px, d, back = false, children }: { px: number; d: string; back?: boolean; children?: ReactNode }) {
  const { colors } = useTheme();
  const id = `flap${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={px} height={px} viewBox={VIEW} style={StyleSheet.absoluteFill} {...decorativeSvg}>
      <Defs>
        <ClipPath id={id}>
          <Path d={`${d}Z`} />
        </ClipPath>
      </Defs>
      <Path d={`${d}Z`} fill={back ? colors.surfaceContainerHigh : colors.surface} />
      <G clipPath={`url(#${id})`}>{children}</G>
      <Path d={d} fill="none" stroke={colors.controlOutline} strokeWidth={96 / px} />
      <Path d={CREASE} stroke={colors.controlOutline} {...PENCIL} />
    </Svg>
  );
}

/** What stays in place while the flap opens. */
function Strip({ px }: { px: number }) {
  return <Paper px={px} d={STRIP} />;
}

function Front({ px }: { px: number }) {
  const { colors } = useTheme();
  return (
    <Paper px={px} d={FLAP}>
      <Path d={MONSTER} fill={colors.fillOnGround} />
      <Path d={HATCH} stroke={colors.controlOutline} {...PENCIL} />
    </Paper>
  );
}

function Back({ px }: { px: number }) {
  const { colors } = useTheme();
  return (
    <Paper px={px} d={FLAP} back>
      <Path d={BACK_HATCH} stroke={colors.controlOutline} {...PENCIL} />
    </Paper>
  );
}
