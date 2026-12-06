import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * Web and tablets: the phone layout in one column, theme.layout.phoneColumn (430px) wide,
 * centred on `surface`. On a phone the column is the whole screen. Everything that pins
 * itself to an edge (tab bar, composer, tips) pins to the column, not the window.
 * Popups are the exception: they cover the window and centre their card.
 */
export function PhoneColumn({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: theme.colors.surface }}>
      <View style={{ flex: 1, width: '100%', maxWidth: theme.layout.phoneColumn, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}
