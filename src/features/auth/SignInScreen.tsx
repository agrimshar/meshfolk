import { useWindowDimensions, View } from 'react-native';

import { Button, Figure, LegalLine, Screen, Text, Wordmark } from '@/components';
import { useTheme } from '@/theme';

import { useSignInScreen } from './hooks';
import { PEEK_STAGE_EXTRA, SHORT_SCREEN, signInPeekHeight } from './model';

/**
 * Sign in (01-Main, 51-MainDark). Route: app/(auth)/sign-in.tsx. Buttons per signInMethods (src/lib/platform.ts); actions in ./signIn.ts; LegalLine at the foot (Terms and Privacy Policy open in the app).
 *
 * Top to bottom: Wordmark, the peek Figure on its stage, headline and sub line, then the
 * buttons pinned to the foot. Apple is the one filled button; when neither Apple nor Google
 * shows (Expo Go), email takes the filled look instead.
 *
 * The frame is 844 tall. On a shorter window the logo and the gaps get smaller and the peek
 * scales with the height (signInPeekHeight: 130 on an iPhone SE, 96 at the least). When it
 * still does not fit (320 by 568, a phone browser with its bars), the screen scrolls.
 */
export function SignInScreen() {
  const theme = useTheme();
  const m = useSignInScreen();
  const onlyEmail = !m.methods.apple && !m.methods.google;
  const height = useWindowDimensions().height;
  const short = height < SHORT_SCREEN;
  const peek = signInPeekHeight(height);

  return (
    <Screen top={60} bottom={32} padX={24} scroll>
      <Wordmark height={short ? 44 : 56} />
      <View
        style={{
          height: peek + PEEK_STAGE_EXTRA,
          marginTop: short ? theme.space[2] : theme.space[6],
          marginHorizontal: -theme.space[4],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Figure scene="peek" height={peek} />
      </View>
      <View style={{ marginTop: short ? theme.space[6] : 40, marginHorizontal: theme.space[2] }}>
        <Text variant="display" accessibilityRole="header">
          {m.copy.headline}
        </Text>
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
          {m.copy.sub}
        </Text>
      </View>
      <View style={{ marginTop: 'auto', paddingTop: theme.space[6], gap: theme.space[3] }}>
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
