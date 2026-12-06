import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';

import {
  Button,
  Field,
  Figure,
  IconButton,
  icons,
  Screen,
  Text,
  useFrameInsets,
  useKeyboardScrollToEnd,
} from '@/components';
import { useTheme } from '@/theme';

import { useSentenceStep } from './hooks';
import { SENTENCE_FIGURE, sentenceFigureHeight } from './sentenceLayout';

/**
 * Onboarding step 2 (03-OnbBio). Route: app/(onboarding)/sentence.tsx.
 *
 * Back and "Step 2 of 3", the bubble figure, the headline, a four-line sentence field with
 * its hint and the mic (voice input, fixes handoff F5; hidden in Expo Go, Firefox and Brave), then
 * Continue pinned to the foot. The content scrolls above the keyboard; the button stays
 * visible. From a tap on the mic until the person types again, the content keeps its end
 * in view: the field's last line and the line under it ("Tidying…") show above Continue
 * on a short window too (320x568; 375x553, Safari with its bars). On a short window the
 * figure is smaller, so the whole field and its mic show when the step opens (sentenceLayout.ts).
 */
export function SentenceScreen() {
  const theme = useTheme();
  const m = useSentenceStep();
  // iOS: with the keyboard up, keep the field and its hint above Continue.
  const scroll = useRef<ScrollViewInstance>(null);
  useKeyboardScrollToEnd(scroll);
  // A short window (320x568; 375x553, Safari with its bars): the figure gives up room so the
  // whole field, with its mic, shows above Continue when the step opens (sentenceLayout.ts).
  // The window's height with no keyboard is the tallest seen at this width: an on-screen
  // keyboard can make a web window shorter, and the figure must not change size with it.
  const frame = useFrameInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [tallest, setTallest] = useState({ width: windowWidth, height: windowHeight });
  if (tallest.width !== windowWidth || tallest.height < windowHeight) {
    setTallest({ width: windowWidth, height: windowHeight });
  }
  const fullHeight = tallest.width === windowWidth ? Math.max(tallest.height, windowHeight) : windowHeight;
  // The scroll area: the window less the screen's padding, the gap and Continue.
  const room = fullHeight - frame.top(56) - frame.bottom(40) - theme.space[4] - theme.space[14];
  const figure = fullHeight > 0 ? sentenceFigureHeight(room) : SENTENCE_FIGURE;
  // Voice: scroll to the end when the mic starts and when the words land, and each time the
  // field grows meanwhile. Typing ends it. Where everything fits there is nothing to scroll.
  const followVoice = useRef(false);
  const busy = m.speech.busy;
  useEffect(() => {
    if (busy) followVoice.current = true;
    if (followVoice.current) scroll.current?.scrollToEnd({ animated: true });
  }, [busy]);
  const keepVoiceEnd = () => {
    if (followVoice.current) scroll.current?.scrollToEnd({ animated: true });
  };
  const type = (text: string) => {
    followVoice.current = false;
    m.setValue(text);
  };

  return (
    <Screen top={56} bottom={40} padX={24} keyboard>
      <ScrollView
        ref={scroll}
        onContentSizeChange={keepVoiceEnd}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        /* Web: see Screen (on-drag would blur the field on any scroll). */
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton icon={icons.back} accessibilityLabel={m.backLabel} onPress={m.back} />
          <Text variant="label" color="onSurfaceVariant">
            {m.step}
          </Text>
        </View>
        <View style={{ marginTop: theme.space[4], alignItems: 'flex-start' }}>
          <Figure scene="bubble" height={figure} />
        </View>
        <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }}>
          {m.title}
        </Text>
        <View style={{ marginTop: theme.space[8] }}>
          <Field
            multiline
            rows={4}
            value={m.value}
            onChangeText={type}
            accessibilityLabel={m.fieldLabel}
            hint={m.hint}
            maxLength={m.maxLength}
            autoCapitalize="sentences"
            speech={m.speech}
          />
        </View>
      </ScrollView>
      <View style={{ marginTop: theme.space[4], gap: theme.space[3] }}>
        <Button label={m.continueLabel} block disabled={!m.canContinue} onPress={m.next} />
      </View>
    </Screen>
  );
}
