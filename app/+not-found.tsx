import { Link } from 'expo-router';
import { View } from 'react-native';

import { Screen, Text } from '@/components';
import { useTheme } from '@/theme';

/** Unknown link. Not in the design; kept to one line and a way home. */
export default function NotFound() {
  const theme = useTheme();
  return (
    <Screen padX={24}>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text variant="screenTitle">This page does not exist.</Text>
        <Link href="/" style={{ marginTop: theme.space[4] }}>
          <Text variant="bodyStrong">Go to meshfolk</Text>
        </Link>
      </View>
    </Screen>
  );
}
