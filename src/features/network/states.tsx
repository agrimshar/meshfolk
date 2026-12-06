// The Network moments no frame draws: something still loading, and something that failed.
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Text } from '@/components';
import { nativeScreenReaderHidden } from '@/lib/accessibility';
import { useTheme } from '@/theme';

/** The spinner waits this long, so a fast load shows nothing at all. */
const SPINNER_DELAY_MS = 400;

/** "Try again": the next step after a failed load (handoff: every failure offers one). */
export const TRY_AGAIN = 'Try again';

/** A quiet spinner after a short delay. Takes no space until it shows. */
export function DelayedSpinner() {
  const theme = useTheme();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), SPINNER_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  return show ? <ActivityIndicator color={theme.colors.onSurfaceVariant} accessibilityLabel="Loading" /> : null;
}

/**
 * Fills the space it is given: the delayed spinner, centred above the tab bar.
 * `underScrim` (Network, the search bar open with no text): iOS and Android screen readers skip it.
 */
export function LoadingState({ underScrim = false }: { underScrim?: boolean } = {}) {
  const theme = useTheme();
  return (
    <View
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: theme.layout.tabBarClearance }}
      {...nativeScreenReaderHidden(underScrim)}
    >
      <DelayedSpinner />
    </View>
  );
}

/**
 * Fills the space it is given: what happened (the hook's line, announced), and "Try again"
 * when there is a retry. `underScrim`: as LoadingState.
 */
export function ErrorState({ text, onRetry, underScrim = false }: { text: string; onRetry?: () => void; underScrim?: boolean }) {
  const theme = useTheme();
  return (
    <View
      {...nativeScreenReaderHidden(underScrim)}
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
      {onRetry ? <Button label={TRY_AGAIN} variant="tonal" onPress={onRetry} style={{ alignSelf: 'center' }} /> : null}
    </View>
  );
}
