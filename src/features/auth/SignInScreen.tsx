import { useWindowDimensions, View } from 'react-native';

import { Figure, Screen, Text, Wordmark } from '@/components';
import { useTheme } from '@/theme';

import { SHORT_SCREEN, signInCopy, signInPictureHeight } from './model';
import { SignInChoices } from './SignInChoices';

/**
 * Sign in (01-Main, 51-MainDark). Route: app/(auth)/sign-in.tsx.
 *
 * What this is, in one picture and one line: two monsters on either end of a string, and the
 * people you've met. Then the ways in (SignInChoices) at the foot. The drawing takes what the
 * window leaves (signInPictureHeight); when it still does not fit, the screen scrolls.
 */
export function SignInScreen() {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const short = height < SHORT_SCREEN;
  return (
    <Screen top={short ? 32 : 56} bottom={16} padX={24} scroll>
      <Wordmark height={short ? 36 : 48} />
      <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: theme.space[4] }}>
        <Figure scene="string" height={signInPictureHeight(height)} />
      </View>
      <Text variant={short ? 'title' : 'display'} accessibilityRole="header">
        {signInCopy.headline}
      </Text>
      <SignInChoices style={{ marginTop: short ? theme.space[2] : theme.space[4] }} />
    </Screen>
  );
}
