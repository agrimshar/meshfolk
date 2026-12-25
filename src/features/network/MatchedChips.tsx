import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { ChipRow, Icon, icons, TagChip, Text } from '@/components';
import { useReducedMotion, useTheme } from '@/theme';

/**
 * The refining state: matched chips shimmer between these opacities
 * while AI may still add tags (with Reduce Motion they hold at the lower one). They never
 * reach 1 while refining, so "still refining" stays readable in a screenshot.
 */
const REFINING_OPACITY = 0.5;
const REFINING_PEAK = 0.85;

/**
 * The matched tags (.mf-chips, tone match), 12px under what stands over them and at the edge of its
 * words (the frame has them 4px to the left of every row around them). While AI refines
 * the chips shimmer (opacity 0.5 to 0.85 and back, one cycle per
 * theme.motion.durations.typingLoop; Reduce Motion: they hold at 0.5) and, after them, a
 * small icons.ai (18px, accent) with "Refining" (captionStrong, on-surface-variant) shows,
 * also with no chips yet. When the refined tags are in, the chips come back to full over
 * the standard 240ms (120ms with Reduce Motion) and "Refining" goes. The results under
 * them stay usable all along.
 */
export function MatchedChips({
  chips,
  refining,
  refiningLabel,
}: {
  chips: { tag: string; label: string }[];
  refining: boolean;
  refiningLabel: string;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(refining ? REFINING_OPACITY : 1);
  useEffect(() => {
    const { durations, easings } = theme.motion;
    if (refining && !reduceMotion) {
      const half = { duration: durations.typingLoop / 2, easing: easings.fade };
      opacity.set(withRepeat(withSequence(withTiming(REFINING_PEAK, half), withTiming(REFINING_OPACITY, half)), -1));
      return;
    }
    opacity.set(
      withTiming(refining ? REFINING_OPACITY : 1, {
        duration: reduceMotion ? durations.reduced : durations.standard,
        easing: easings.standard,
      }),
    );
  }, [refining, reduceMotion, opacity, theme.motion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <View
      style={{
        marginTop: theme.space[3],
        marginHorizontal: theme.space[2],
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: theme.space[2],
      }}
      accessibilityState={{ busy: refining }}
      // react-native-web drops `busy` from accessibilityState; set the attribute directly.
      aria-busy={refining || undefined}
    >
      {chips.length > 0 ? (
        <Animated.View style={[{ flexShrink: 1 }, style]}>
          <ChipRow>
            {chips.map((chip) => (
              <TagChip key={chip.tag} tag={chip.tag} tone="match" />
            ))}
          </ChipRow>
        </Animated.View>
      ) : null}
      {refining ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1], minHeight: 36 }}>
          <Icon icon={icons.ai} size="sm" color="accent" />
          <Text variant="captionStrong" color="onSurfaceVariant">
            {refiningLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
