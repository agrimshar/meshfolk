import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * Web and tablets: the phone layout in one column, theme.layout.phoneColumn (480px) wide,
 * centred on `surface`. On a phone the column is the whole screen. Everything that pins
 * itself to an edge (tab bar, composer, the guided tour, toasts) pins to the column, not the window.
 * Popups are the exception: they cover the window and centre their card.
 *
 * On web this View paints no ground: the page does (src/theme/web.ts, CSS before any
 * bundle, then applyWebTheme). A painted ground here would be in the static HTML in the
 * light scheme and flash cream on a dark device before hydration.
 */
export function PhoneColumn({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: Platform.OS === 'web' ? undefined : theme.colors.surface }}>
      <View style={{ flex: 1, width: '100%', maxWidth: theme.layout.phoneColumn, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}
