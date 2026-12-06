import { View } from 'react-native';

import { Button, Figure, LegalLine, Screen, Text, Wordmark } from '@/components';
import { useTheme } from '@/theme';

import { useSignInScreen } from './hooks';

/**
 * Sign in (01-Main, 51-MainDark). Route: app/(auth)/sign-in.tsx. Buttons per signInMethods (src/lib/platform.ts); actions in ./signIn.ts; LegalLine at the foot (Terms and Privacy Policy open in the app).
 *
 * Top to bottom: Wordmark, the peek Figure on its stage, headline and sub line, then the
 * buttons pinned to the foot. Apple is the one filled button; when neither Apple nor Google
 * shows (Expo Go), email takes the filled look instead.
 */
export function SignInScreen() {
  const theme = useTheme();
  const m = useSignInScreen();
  const onlyEmail = !m.methods.apple && !m.methods.google;

  return (
    <Screen top={60} bottom={32} padX={24}>
      <Wordmark />
      <View
        style={{
          height: 230,
          marginTop: theme.space[6],
          marginHorizontal: -theme.space[4],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Figure scene="peek" height={210} />
      </View>
      <View style={{ marginTop: 40, marginHorizontal: theme.space[2] }}>
        <Text variant="display" accessibilityRole="header">
          {m.copy.headline}
        </Text>
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
          {m.copy.sub}
        </Text>
      </View>
      <View style={{ marginTop: 'auto', gap: theme.space[3] }}>
        {m.methods.apple ? (
          <Button
            variant="primary"
            block
            glyph="apple"
            label={m.copy.apple}
            loading={m.pending === 'apple'}
            disabled={m.pending === 'google'}
            onPress={m.continueWithApple}
          />
        ) : null}
        {m.methods.google ? (
          <Button
            variant="outline"
            block
            glyph="google"
            label={m.copy.google}
            loading={m.pending === 'google'}
            disabled={m.pending === 'apple'}
            onPress={m.continueWithGoogle}
          />
        ) : null}
        {m.methods.email ? (
          <Button
            variant={onlyEmail ? 'primary' : 'text'}
            strong={!onlyEmail}
            block
            label={m.copy.email}
            disabled={m.pending !== null}
            onPress={m.continueWithEmail}
          />
        ) : null}
        {m.error ? (
          <Text variant="caption" color="error" align="center" accessibilityRole="alert">
            {m.error}
          </Text>
        ) : null}
        <LegalLine onTerms={m.openTerms} onPrivacy={m.openPrivacy} />
      </View>
    </Screen>
  );
}
