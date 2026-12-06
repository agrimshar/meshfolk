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

import { useNameStep } from './hooks';

/**
 * Onboarding step 1 (02-OnbName). Route: app/(onboarding)/name.tsx.
 *
 * Back and "Step 1 of 3", the nametag figure, the headline, the first-name field with its
 * hint, then Continue pinned to the foot. The content scrolls above the keyboard; the
 * button stays visible. Back signs out (the gate shows Sign in).
 */
export function NameScreen() {
  const theme = useTheme();
  const m = useNameStep();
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
          <Figure scene="nametag" height={132} />
        </View>
        <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }}>
          {m.title}
        </Text>
        <View style={{ marginTop: theme.space[8] }}>
          <Field
            value={m.value}
            onChangeText={m.setValue}
            accessibilityLabel={m.fieldLabel}
            hint={m.hint}
            maxLength={m.maxLength}
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete="given-name"
            textContentType="givenName"
            returnKeyType="next"
            onSubmitEditing={m.next}
          />
        </View>
      </ScrollView>
      <View style={{ marginTop: theme.space[4], gap: theme.space[3] }}>
        <Button label={m.continueLabel} block disabled={!m.canContinue} onPress={m.next} />
      </View>
    </Screen>
  );
}
