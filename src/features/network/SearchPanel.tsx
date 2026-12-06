import { View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { ChipRow, Glass, Icon, icons, SuggestionChip, Text } from '@/components';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

/**
 * The panel under the open Network search bar while the field is empty (fixes handoff F8;
 * no frame draws it). It hangs 8px under the bar (absolute, top 100% of the bar's wrapper,
 * full width) over the scrim, and fades in over theme.motion.durations.standard (Reduce
 * Motion: `reduced`).
 *
 * Glass strong, float, radius-lg, 16px padding:
 * 1. icons.ai (18px, accent) and the line "AI reads your ask and finds who in your network
 *    can help. Names stay private." (bodySmall, on-surface-variant).
 * 2. 12px below: the example asks as SuggestionChips in a ChipRow. A chip calls onPick.
 */
export function SearchPanel({
  line,
  examples,
  onPick,
}: {
  line: string;
  examples: readonly string[];
  onPick: (example: string) => void;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const fade = FadeIn.duration(reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard)
    .easing(theme.motion.easings.standard)
    .reduceMotion(ReduceMotion.Never);
  return (
    <Animated.View
      entering={fade}
      style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: theme.space[2] }}
    >
      <Glass strength="strong" float radius={theme.radius.lg} style={{ padding: theme.space[4], gap: theme.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2] }}>
          {/* Centred on the first line of the text. */}
          <View style={{ height: theme.type.bodySmall.lineHeight, justifyContent: 'center' }}>
            <Icon icon={icons.ai} size="sm" color="accent" />
          </View>
          <Text variant="bodySmall" color="onSurfaceVariant" style={{ flex: 1 }}>
            {line}
          </Text>
        </View>
        <ChipRow>
          {examples.map((example) => (
            <SuggestionChip key={example} label={example} onPress={() => onPick(example)} />
          ))}
        </ChipRow>
      </Glass>
    </Animated.View>
  );
}
