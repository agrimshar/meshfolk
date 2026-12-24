import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, CheckRow, LegalLine, StatusText } from '@/components';
import { useTheme } from '@/theme';

import { useSignInChoices } from './hooks';

/**
 * The ways in: "I'm 18 or older", then Apple, Google and email, then the rules as links. On Sign
 * in, and on the page someone sees who scanned a code without being signed in; there the email
 * form opens on making an account, because a claim waits (useEmailSignIn).
 *
 * Apple is the filled button where it shows; with neither Apple nor Google (Expo Go) email is.
 * On the web Google keeps its own look and email stands beside it, neither filled: either is as
 * good. Apple or Google pressed before the tick says why nothing happened, next to the tick.
 */
export function SignInChoices({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const m = useSignInChoices();
  const { apple, google } = m.methods;
  return (
    <View style={[{ gap: theme.space[3] }, style]}>
      <View>
        <CheckRow label={m.copy.adult} checked={m.adult} onToggle={m.toggleAdult} />
        <StatusText tone="danger">{m.adultError}</StatusText>
      </View>
      {apple ? (
        <Button
          block
          glyph="apple"
          label={m.copy.apple}
          loading={m.pending === 'apple'}
          disabled={m.pending === 'google'}
          onPress={m.continueWithApple}
        />
      ) : null}
      {google ? (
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
      <Button
        variant={apple ? 'text' : google ? 'tonal' : 'primary'}
        strong
        block
        label={m.copy.email}
        disabled={m.pending !== null}
        onPress={m.continueWithEmail}
      />
      <StatusText tone="danger" align="center">
        {m.error}
      </StatusText>
      <LegalLine links={m.legal} />
    </View>
  );
}
