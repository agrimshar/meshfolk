import type { ComponentRef, Ref } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Button, Glass, Text } from '@/components';
import { useTheme } from '@/theme';

/** id of the sentence: the web dialog's aria-describedby. */
export const TOUR_SENTENCE_ID = 'tour-step-sentence';

export type TourCardProps = {
  /** null: a part of one step does not count. */
  count: string | null;
  title: string;
  sentence: string;
  nextLabel: string;
  /** null: no Back (step 1). */
  backLabel: string | null;
  /** null: nothing to skip, the filled button stands alone. */
  skipLabel: string | null;
  /** The tour's fade. The glass fades itself: under a faded parent it would lose its blur. */
  fade: SharedValue<number>;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** Native: the step's words as one block, focused by a screen reader on each step. */
  wordsRef?: Ref<ComponentRef<typeof View>>;
  onLayout?: (e: LayoutChangeEvent) => void;
};

/**
 * The tour's card: strong glass, radius lg (24), padding space-4. The count ("1 of 2", caption,
 * onSurfaceVariant), the serif title (popupTitle 24/30), one sentence (bodySmall 14/20), then one
 * row: Skip tour (text, sm) at the start; Back (text, sm, not on the first step) and the one filled
 * button (sm) at the end. A part of one step has only "Got it". The row wraps with large text.
 *
 * Screen readers (native): count, title and sentence are one element whose label is
 * "2 of 6. Scan theirs. One scan connects you both."; Tour moves focus to it on each step.
 */
export function TourCard({
  count,
  title,
  sentence,
  nextLabel,
  backLabel,
  skipLabel,
  fade,
  onNext,
  onBack,
  onSkip,
  wordsRef,
  onLayout,
}: TourCardProps) {
  const theme = useTheme();
  const { space } = theme;
  const native = Platform.OS !== 'web';
  const faded = useAnimatedStyle(() => ({ opacity: fade.get() }));
  return (
    <Glass strength="strong" float radius={theme.radius.lg} fade={fade} style={{ padding: space[4] }} onLayout={onLayout}>
      <Animated.View style={faded}>
        <View
          ref={wordsRef}
          accessible={native ? true : undefined}
          accessibilityLabel={native ? [count, title, sentence].filter(Boolean).join('. ') : undefined}
        >
          {count ? (
            <Text variant="caption" color="onSurfaceVariant" style={{ marginBottom: space[1] }}>
              {count}
            </Text>
          ) : null}
          <Text variant="popupTitle" accessibilityRole="header">
            {title}
          </Text>
          <Text variant="bodySmall" nativeID={TOUR_SENTENCE_ID} style={{ marginTop: space[1] }}>
            {sentence}
          </Text>
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            marginTop: space[3],
            gap: space[2],
          }}
        >
          {/* The text buttons' own 16px padding lines their labels up with the words above. */}
          {skipLabel ? (
            <Button variant="text" size="sm" label={skipLabel} onPress={onSkip} style={{ marginLeft: -space[4], marginRight: 'auto' }} />
          ) : null}
          {backLabel ? <Button variant="text" size="sm" label={backLabel} onPress={onBack} /> : null}
          <Button size="sm" label={nextLabel} onPress={onNext} />
        </View>
      </Animated.View>
    </Glass>
  );
}
