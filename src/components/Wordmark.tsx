import { View } from 'react-native';

import { useTheme } from '@/theme';

import { MeshfolkMark } from './MeshfolkMark';
import { Text } from './Text';

/**
 * The wordmark (.mf-wordmark): a 26px `on-surface` disc holding the mark in `surface`,
 * then "meshfolk" in Source Serif 4 600, 22/26, lowercase, 8px apart. Sign in only.
 */
export function Wordmark() {
  const theme = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
      accessible
      accessibilityRole="header"
      accessibilityLabel="meshfolk"
    >
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors.onSurface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MeshfolkMark size={14} color="surface" />
      </View>
      <Text variant="wordmark">meshfolk</Text>
    </View>
  );
}
