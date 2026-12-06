// The profile moments no frame draws: still loading, not available, failed to load. Each
// fills the space under the header. The header shows only Back in these states, so nothing
// about a person I may not see is shown (security requirement 11).
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Text } from '@/components';
import { useTheme } from '@/theme';

/** The spinner waits this long, so a fast load (or a cached profile) shows nothing at all. */
const SPINNER_DELAY_MS = 400;

/** "Try again" after a failed load (handoff: every failure offers a next step). */
export const TRY_AGAIN = 'Try again';

export function ProfileLoading() {
  const theme = useTheme();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), SPINNER_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: theme.space[12] }}>
      {show ? <ActivityIndicator color={theme.colors.onSurfaceVariant} accessibilityLabel="Loading" /> : null}
    </View>
  );
}

/** What happened, in the hook's words, and "Try again" when trying again can help. */
export function ProfileProblem({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[6],
        paddingBottom: theme.space[12],
      }}
    >
      <Text variant="body" color="onSurfaceVariant" align="center" accessibilityRole="alert">
        {text}
      </Text>
      {onRetry ? <Button label={TRY_AGAIN} variant="tonal" onPress={onRetry} style={{ alignSelf: 'center' }} /> : null}
    </View>
  );
}
