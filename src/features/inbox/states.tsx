// The moments no frame draws, shared by Inbox and Past requests: a list still loading, and
// a list that failed to load.
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Text } from '@/components';
import { useTheme } from '@/theme';

/** The spinner waits this long, so a fast load shows nothing at all. */
const SPINNER_DELAY_MS = 400;

/** Fills the space under the header: a quiet spinner, centred above the tab bar, after a short delay. */
export function LoadingState() {
  const theme = useTheme();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), SPINNER_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: theme.layout.tabBarClearance }}>
      {show ? <ActivityIndicator color={theme.colors.onSurfaceVariant} accessibilityLabel="Loading" /> : null}
    </View>
  );
}

/** Fills the space under the header: what happened (the hook's line) and "Try again". */
export function ErrorState({ text, onRetry }: { text: string; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space[4],
        paddingHorizontal: theme.space[6],
        paddingBottom: theme.layout.tabBarClearance,
      }}
    >
      <Text variant="body" color="onSurfaceVariant" align="center" accessibilityRole="alert">
        {text}
      </Text>
      <Button label="Try again" variant="tonal" onPress={onRetry} style={{ alignSelf: 'center' }} />
    </View>
  );
}
