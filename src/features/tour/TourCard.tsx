import type { ComponentRef, Ref } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';

import { Button, Glass, Text } from '@/components';
import { useTheme } from '@/theme';

/** id of the sentence: the web dialog's aria-describedby. */
export const TOUR_SENTENCE_ID = 'tour-step-sentence';

export type TourCardProps = {
  count: string;
  title: string;
  sentence: string;
  nextLabel: string;
  /** null: no Back (step 1). */
  backLabel: string | null;
  skipLabel: string;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** Native: the step's words as one block, focused by a screen reader on each step. */
  wordsRef?: Ref<ComponentRef<typeof View>>;
  onLayout?: (e: LayoutChangeEvent) => void;
};

/**
 * The tour's card (handoff F17): strong glass, radius lg (24), padding space-4. The count
 * ("2 of 6", caption, onSurfaceVariant), the serif title (popupTitle 24/30), one sentence
 * (bodySmall 14/20), then one row: Skip tour (text, sm) at the start; Back (text, sm, not
 * on step 1) and Next or Done (the one filled button, sm) at the end. Next and Done buzz
 * light (Button's primary default); the text buttons do not.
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
  onNext,
  onBack,
  onSkip,
  wordsRef,
  onLayout,
}: TourCardProps) {
  const theme = useTheme();
  const { space } = theme;
  const native = Platform.OS !== 'web';
  return (
    <Glass strength="strong" float radius={theme.radius.lg} style={{ padding: space[4] }} onLayout={onLayout}>
      <View
        ref={wordsRef}
        accessible={native ? true : undefined}
        accessibilityLabel={native ? `${count}. ${title}. ${sentence}` : undefined}
      >
        <Text variant="caption" color="onSurfaceVariant">
          {count}
        </Text>
        <Text variant="popupTitle" accessibilityRole="header" style={{ marginTop: space[1] }}>
          {title}
        </Text>
        <Text variant="bodySmall" nativeID={TOUR_SENTENCE_ID} style={{ marginTop: space[1] }}>
          {sentence}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space[3], gap: space[2] }}>
        {/* The text buttons' own 16px padding lines their labels up with the words above. */}
        <Button variant="text" size="sm" label={skipLabel} onPress={onSkip} style={{ marginLeft: -space[4], marginRight: 'auto' }} />
        {backLabel ? <Button variant="text" size="sm" label={backLabel} onPress={onBack} /> : null}
        <Button size="sm" label={nextLabel} onPress={onNext} />
      </View>
    </Glass>
  );
}
