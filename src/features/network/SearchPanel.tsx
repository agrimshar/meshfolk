import { useEffect } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { ChipRow, Glass, Icon, icons, SuggestionChip, Text, Touchable, useFrameInsets, useKeyboardHeight, useLineHeight } from '@/components';
import { useWebKeyboardInset } from '@/components/useWebKeyboardInset';
import { useReducedMotion, useTheme } from '@/theme';

/**
 * Under the open search bar while the field is empty: what a search does, a few asks to start from
 * (my own from before, then fixed ones), and the way to the asks I keep. Glass over the scrim, 8px
 * under the bar. It fades in, and never runs under the tab bar or the keyboard: what does not fit
 * scrolls.
 */
export function SearchPanel({
  line,
  ai,
  examples,
  onPick,
  kept,
  top,
}: {
  line: string;
  /** The line is about AI: its icon stands before it. */
  ai: boolean;
  examples: readonly string[];
  onPick: (example: string) => void;
  kept: { label: string; open: () => void } | null;
  /** The bottom edge of the search bar on the screen. */
  top: number;
}) {
  const { layout, motion, radius, space } = useTheme();
  const reduced = useReducedMotion();
  const frame = useFrameInsets();
  const { height } = useWindowDimensions();
  const keyboard = Math.max(useKeyboardHeight(), useWebKeyboardInset());
  const firstLine = useLineHeight('bodySmall');
  const foot = keyboard > 0 ? keyboard : frame.bottom(layout.tabBar.bottom + layout.tabBar.height);

  const fade = useSharedValue(0);
  useEffect(() => {
    fade.set(withTiming(1, { duration: reduced ? motion.durations.reduced : motion.durations.standard, easing: motion.easings.standard }));
  }, [fade, reduced, motion]);
  const content = useAnimatedStyle(() => ({ opacity: fade.get() }));

  return (
    <View style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: space[2] }}>
      <Glass strength="strong" float radius={radius.lg} fade={fade}>
        <Animated.View style={content}>
          <ScrollView
            style={{ maxHeight: Math.max(MIN_HEIGHT, height - top - foot - 2 * space[2]) }}
            contentContainerStyle={{ padding: space[4], gap: space[3] }}
            alwaysBounceVertical={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
              {ai ? (
                <View style={{ height: firstLine, justifyContent: 'center' }}>
                  <Icon icon={icons.ai} size="sm" color="accent" />
                </View>
              ) : null}
              <Text variant="bodySmall" color="onSurfaceVariant" style={{ flex: 1 }}>
                {line}
              </Text>
            </View>
            <ChipRow>
              {examples.map((example) => (
                <SuggestionChip key={example} label={example} onPress={() => onPick(example)} />
              ))}
            </ChipRow>
            {kept ? (
              <Touchable
                feedback="row"
                onPress={kept.open}
                accessibilityLabel={kept.label}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: layout.minTouch, marginBottom: -space[2] }}
              >
                <Text variant="label" style={{ flex: 1 }}>
                  {kept.label}
                </Text>
                <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
              </Touchable>
            ) : null}
          </ScrollView>
        </Animated.View>
      </Glass>
    </View>
  );
}

/** Two lines and a chip: less than this helps nobody, however short the window. */
const MIN_HEIGHT = 120;
