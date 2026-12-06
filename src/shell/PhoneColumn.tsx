import { useSyncExternalStore, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { PaperGrain } from '@/components';
import { useTheme } from '@/theme';

const noSubscription = () => () => {};

/**
 * Web and tablets: the phone layout in one column, theme.layout.phoneColumn (480px) wide,
 * centred on `surface`. On a phone the column is the whole screen. Everything that pins
 * itself to an edge (tab bar, composer, the guided tour, toasts) pins to the column, not the window.
 * Popups are the exception: they cover the window and centre their card.
 *
 * On web this View paints no ground: the page does (src/theme/web.ts, CSS before any
 * bundle, then applyWebTheme). A painted ground here would be in the static HTML in the
 * light scheme and flash cream on a dark device before hydration.
 *
 * Web, window wider than the column: the paper grain (PaperGrain, the same layer every
 * Screen paints) covers the whole window behind the column, with no corner tints, so the
 * column's edge is not a hard seam of flat surface against paper. The column then gets a
 * 1px left and right border in `colors.outline`, a fine deliberate line. Both appear only
 * after mount (false on the server and while hydrating, true after, as ThemeProvider's
 * useHydrated; the lint rule forbids a state set in an effect), because nothing painted here may be in the
 * static HTML (see above; the static render has no window size either). Not wider than
 * the column, and on native: no grain here, no border, nothing changes.
 */
export function PhoneColumn({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const wide = Platform.OS === 'web' && mounted && width > theme.layout.phoneColumn;
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: Platform.OS === 'web' ? undefined : theme.colors.surface }}>
      {wide ? <PaperGrain /> : null}
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: theme.layout.phoneColumn,
          overflow: 'hidden',
          ...(wide ? { borderLeftWidth: 1, borderRightWidth: 1, borderColor: theme.colors.outline } : null),
        }}
      >
        {children}
      </View>
    </View>
  );
}
