import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Button, Glass, Text } from '@/components';
import { useTheme } from '@/theme';

import type { CardHeight } from './model';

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
  /** null on the last step: nothing to skip. */
  skipLabel: string | null;
  /** The tour's fade. The glass fades itself: under a faded parent it would lose its blur. */
  fade: SharedValue<number>;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** Native: the step's words as one block, focused by a screen reader on each step. */
  wordsRef?: Ref<ComponentRef<typeof View>>;
  /** The height it was given where there is less room than it needs (placeCard); null: its own. */
  height: number | null;
  /** What it needs, whatever it was given. */
  onHeight: (height: CardHeight) => void;
};

/** Of the words, always in view: the title. */
const LEAST_WORDS = 48;

/**
 * The tour's card: strong glass, radius lg (24), padding space-4. The count ("1 of 2", caption,
 * onSurfaceVariant), the serif title (popupTitle 24/30), one sentence (bodySmall 14/20), then one
 * row: Skip tour (text, sm) at the start; Back (text, sm, not on the first step) and the one filled
 * button (sm) at the end. The last step has no Skip tour, a part of one step only "Got it". The row
 * wraps with large text.
 *
 * With `height` the words scroll over a hairline and begin with the title; the count goes to their
 * end, and so does Skip tour where the buttons would take two rows. (So arranged it never needs less
 * than before: the card cannot go back and forth between the two.)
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
  height,
  onHeight,
}: TourCardProps) {
  const theme = useTheme();
  const { space, stroke } = theme;
  const native = Platform.OS !== 'web';
  const faded = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const short = height !== null;

  const scroll = useRef<ScrollViewInstance>(null);
  const heights = useRef({ words: 0, foot: 0 });
  const measure = (part: Partial<typeof heights.current>) => {
    Object.assign(heights.current, part);
    const { words, foot } = heights.current;
    if (!words || !foot) return;
    const rest = Math.round(foot) + space[3] + 2 * space[4];
    onHeight({ all: Math.round(words) + rest, least: LEAST_WORDS + rest });
  };
  const [widths, setWidths] = useState({ row: 0, skip: 0, back: 0, next: 0 });
  const wide = (part: keyof typeof widths, width: number) => setWidths((w) => (w[part] === width ? w : { ...w, [part]: width }));
  const buttons = (skipLabel ? widths.skip - space[4] + space[2] : 0) + (backLabel ? widths.back + space[2] : 0) + widths.next;
  // Little room, and the buttons do not fit on one row.
  const below = short && widths.row > 0 && buttons > widths.row + 1;
  // Each step starts at its top.
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [title]);

  const counted = (margin: object) =>
    count ? (
      <Text variant="caption" color="onSurfaceVariant" style={margin}>
        {count}
      </Text>
    ) : null;
  const sized = (part: 'skip' | 'back' | 'next', button: ReactNode, style?: object) => (
    <View style={style} onLayout={(e) => wide(part, e.nativeEvent.layout.width)}>
      {button}
    </View>
  );
  // The text buttons' own 16px padding lines their labels up with the words above.
  const skip = skipLabel
    ? sized('skip', <Button variant="text" size="sm" label={skipLabel} onPress={onSkip} />, {
        marginLeft: -space[4],
        marginRight: 'auto',
        alignSelf: 'flex-start',
        marginTop: below ? space[3] : 0,
      })
    : null;

  return (
    <Glass strength="strong" float radius={theme.radius.lg} fade={fade} style={{ padding: space[4], height: height ?? undefined }}>
      <Animated.View style={[{ flexShrink: 1 }, faded]}>
        <ScrollView
          ref={scroll}
          scrollEnabled={short}
          alwaysBounceVertical={false}
          onContentSizeChange={(_, words) => measure({ words })}
          style={{ flexGrow: 0, flexShrink: 1, borderBottomWidth: short ? stroke.hairline : 0, borderColor: theme.colors.outline }}
        >
          <View
            ref={wordsRef}
            accessible={native ? true : undefined}
            accessibilityLabel={native ? [count, title, sentence].filter(Boolean).join('. ') : undefined}
          >
            {short ? null : counted({ marginBottom: space[1] })}
            <Text variant="popupTitle" accessibilityRole="header">
              {title}
            </Text>
            <Text variant="bodySmall" nativeID={TOUR_SENTENCE_ID} style={{ marginTop: space[1] }}>
              {sentence}
            </Text>
            {short ? counted({ marginTop: space[1] }) : null}
          </View>
          {below ? skip : null}
        </ScrollView>
        <View
          onLayout={({ nativeEvent: { layout } }) => {
            measure({ foot: layout.height });
            wide('row', layout.width);
          }}
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            marginTop: space[3],
            gap: space[2],
          }}
        >
          {below ? null : skip}
          {backLabel ? sized('back', <Button variant="text" size="sm" label={backLabel} onPress={onBack} />) : null}
          {sized('next', <Button size="sm" label={nextLabel} onPress={onNext} />)}
        </View>
      </Animated.View>
    </Glass>
  );
}
