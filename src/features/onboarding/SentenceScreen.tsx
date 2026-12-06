import { useRef } from 'react';
import { Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';

import {
  Button,
  Field,
  Figure,
  IconButton,
  icons,
  Screen,
  Text,
  useKeyboardScrollToEnd,
} from '@/components';
import { useTheme } from '@/theme';

import { useSentenceStep } from './hooks';

/**
 * Onboarding step 2 (03-OnbBio). Route: app/(onboarding)/sentence.tsx.
 *
 * Back and "Step 2 of 3", the bubble figure, the headline, a four-line sentence field with
 * its hint and the mic (voice input, fixes handoff F5; hidden in Expo Go, Firefox and Brave), then
 * Continue pinned to the foot. The content scrolls above the keyboard; the button stays
 * visible.
 */
export function SentenceScreen() {
  const theme = useTheme();
  const m = useSentenceStep();
  // iOS: with the keyboard up, keep the field and its hint above Continue.
  const scroll = useRef<ScrollViewInstance>(null);
  useKeyboardScrollToEnd(scroll);

  return (
    <Screen top={56} bottom={40} padX={24} keyboard>
      <ScrollView
        ref={scroll}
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
          <Figure scene="bubble" height={132} />
        </View>
        <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }}>
          {m.title}
        </Text>
        <View style={{ marginTop: theme.space[8] }}>
          <Field
            multiline
            rows={4}
            value={m.value}
            onChangeText={m.setValue}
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
