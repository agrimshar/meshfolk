import { useRef } from 'react';
import { View } from 'react-native';

import { Button, Field, IconButton, icons, Screen, Text, type TextInputRef } from '@/components';
import { useTheme } from '@/theme';

import { useEmailSignIn } from './hooks';

/**
 * Email sign-in (not drawn in the frames). Route: app/(auth)/email.tsx.
 *
 * Back button, title, email and password fields, then the submit button pinned to the foot
 * with the form error and the switch between sign in and create account.
 */
export function EmailSignInScreen() {
  const theme = useTheme();
  const m = useEmailSignIn();
  const signUp = m.mode === 'signUp';
  // Return on the email field moves on to the password, with the keyboard kept up.
  const password = useRef<TextInputRef>(null);

  return (
    <Screen top={56} bottom={40} padX={24} keyboard scroll>
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon={icons.back} accessibilityLabel={m.copy.back} onPress={m.back} />
      </View>
      <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[6] }}>
        {m.title}
      </Text>
      <View style={{ marginTop: theme.space[8], gap: theme.space[3] }}>
        <Field
          variant="filled"
          value={m.email}
          onChangeText={m.setEmail}
          accessibilityLabel={m.copy.emailLabel}
          placeholder={m.copy.emailPlaceholder}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => password.current?.focus()}
          autoFocus
          error={m.errors.email ?? undefined}
        />
        <Field
          ref={password}
          value={m.password}
          onChangeText={m.setPassword}
          accessibilityLabel={m.copy.passwordLabel}
          placeholder={m.copy.passwordPlaceholder}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={signUp ? 'new-password' : 'current-password'}
          textContentType={signUp ? 'newPassword' : 'password'}
          returnKeyType="go"
          onSubmitEditing={m.submit}
          hint={m.passwordHint ?? undefined}
          error={m.errors.password ?? undefined}
        />
      </View>
      <View style={{ marginTop: 'auto', paddingTop: theme.space[6], gap: theme.space[3] }}>
        <Button variant="primary" block label={m.submitLabel} loading={m.pending} onPress={m.submit} />
        {m.errors.form ? (
          <Text variant="caption" color="error" align="center" accessibilityRole="alert">
            {m.errors.form}
          </Text>
        ) : m.notice ? (
          <Text variant="caption" color="onSurfaceVariant" align="center" accessibilityLiveRegion="polite">
            {m.notice}
          </Text>
        ) : null}
        <Button variant="text" block label={m.switchLabel} disabled={m.pending} onPress={m.switchMode} />
      </View>
    </Screen>
  );
}
