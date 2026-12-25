import { View } from 'react-native';

import { Button, Figure, Screen, Text } from '@/components';
import { useTheme } from '@/theme';

/**
 * Signed in, but the profile could not load and nothing is cached (first launch with no
 * connection, or the server is down). Not in the design: copy decided here, flagged.
 */
export function GateError({ onRetry }: { onRetry: () => void }) {
  const theme = useTheme();
  return (
    <Screen top={56} bottom={40} padX={24}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 120 }}>
        <Figure scene="sleepy" height={170} />
        <Text variant="screenTitle" align="center" accessibilityRole="header" style={{ marginTop: 20 }}>
          Can&apos;t reach meshfolk right now.
        </Text>
        <Text variant="emptyBody" color="onSurfaceVariant" align="center" style={{ marginTop: theme.space[2], maxWidth: 280 }}>
          Check your connection, then try again.
        </Text>
      </View>
      <Button label="Try again" block onPress={onRetry} />
    </Screen>
  );
}
