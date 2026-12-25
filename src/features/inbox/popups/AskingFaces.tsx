import { useEffect, useMemo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Avatar, avatarSizes } from '@/components';
import { decorativeSvg } from '@/components/decorative';
import { threadThrough } from '@/components/hand/geometry';
import { useReducedMotion, useTheme } from '@/theme';

/** As the dotted thread of a Timeline: round dots, a little apart. */
const DOTS = [0.5, 6];
/** Room above and below the line for its swing and its round ends. */
const SWAY = 12;

/**
 * The asker on the left, whoever I introduce on the right, and nothing between them while I still
 * write. `sent`: a dotted thread leaves the asker and stops halfway, because the rest of the way is
 * their yes. It becomes one line only in the moment of an introduction (features/inbox/moment).
 *
 * Faces 64, in a small window or with several people 48, clear of the popup's close button. With
 * Reduce Motion the dots are simply there. Decorative: the title names everyone.
 */
export function AskingFaces({ asker, people, seed, sent }: { asker: number; people: readonly number[]; seed: string; sent: boolean }) {
  const theme = useTheme();
  const { durations, easings } = theme.motion;
  const reduced = useReducedMotion();
  const small = useWindowDimensions().width < theme.layout.compactWidth || people.length > 1;
  const size = small ? 'md' : 'chain';
  const face = avatarSizes[size];
  const gap = small ? theme.space[10] : theme.space[14];
  // From the middle of the asker's face, behind it, to halfway across the gap.
  const reach = (face + gap) / 2;
  const { d } = useMemo(() => threadThrough([[0, SWAY], [reach, SWAY]], seed)[0], [reach, seed]);
  const drawn = useSharedValue(0);
  useEffect(() => {
    if (sent) drawn.set(reduced ? 1 : withTiming(1, { duration: durations.progress, easing: easings.standard }));
  }, [sent, reduced, drawn, durations, easings]);
  // The dots come out from under the face. A dash cannot draw a line that is dotted already.
  const shown = useAnimatedStyle(() => ({ width: face / 2 + (reach + SWAY - face / 2) * drawn.get() }));

  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', marginBottom: theme.space[4] }}
    >
      <Animated.View style={[{ position: 'absolute', left: face / 2, top: face / 2 - SWAY, height: SWAY * 2, overflow: 'hidden' }, shown]}>
        <Svg width={reach + SWAY} height={SWAY * 2} viewBox={`0 0 ${reach + SWAY} ${SWAY * 2}`} {...decorativeSvg}>
          <Path d={d} fill="none" stroke={theme.colors.accent} strokeWidth={theme.stroke.selected} strokeLinecap="round" strokeDasharray={DOTS} />
        </Svg>
      </Animated.View>
      <Avatar face={asker} size={size} />
      {people.map((person, i) => (
        <Avatar key={i} face={person} size={size} halo={i > 0 ? 'stack' : undefined} style={{ marginLeft: i === 0 ? gap : -theme.space[4] }} />
      ))}
    </View>
  );
}
