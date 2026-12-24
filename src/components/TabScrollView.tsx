import type { ReactNode, Ref } from 'react';
import { Platform, ScrollView, type ScrollViewInstance, type ScrollViewProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { useWebKeyboardInset } from './useWebKeyboardInset';

/**
 * A vertical ScrollView for tab screens whose content scrolls under the floating tab bar
 * (.mf-scroll, .mf-people-list). Use it for Inbox (busy), All people and Past requests.
 *
 * - flex 1, minHeight 0.
 * - Bleeds to the screen edges: marginHorizontal = -16 (the Screen's padX), and the
 *   content gets paddingHorizontal `padX`: 16 for card lists (Inbox, Past requests),
 *   24 for plain rows on the ground (All people).
 * - contentContainerStyle paddingBottom = theme.layout.tabBarClearance (132), so the last
 *   row rests fully above the bar.
 * - Fade (web only): style { maskImage: theme.layout.listFadeMask, WebkitMaskImage: same }
 *   (cast through ViewStyle like Glass's webBackdrop). While iOS Safari's keyboard is up
 *   (useWebKeyboardInset above 0) the tab bar is hidden, so the mask is
 *   theme.layout.listFadeMaskTop: the top fade only. Native: no fade; the glass bar
 *   is enough.
 * - showsVerticalScrollIndicator false. keyboardShouldPersistTaps "handled".
 * - All other ScrollView props pass through (refreshControl, onScroll).
 * - `ref` reaches the React Native ScrollView (scrollTo, scrollToEnd). React 19: a plain prop.
 * For a list longer than about 50 rows use a FlatList with the same margins, padding
 * and `fadeMask` instead (All people with many people, Chats).
 *
 * Used by: 08-People, 30-InboxBusy.
 */
export type TabScrollViewProps = Omit<ScrollViewProps, 'contentContainerStyle' | 'style'> & {
  children: ReactNode;
  /** @default 16 */
  padX?: 16 | 24;
  /** Space above the list, as drawn (All people: 16). @default 0 */
  marginTop?: number;
  /** The ScrollView underneath, for `scrollTo` and `scrollToEnd`. */
  ref?: Ref<ScrollViewInstance>;
};

export function TabScrollView({ children, padX = 16, marginTop = 0, ref, ...rest }: TabScrollViewProps) {
  const theme = useTheme();
  // Web: while iOS Safari's keyboard is up the tab bar is hidden (TabBar), so nothing is under
  // the list's end to fade into. 0 on native.
  const barHidden = useWebKeyboardInset() > 0;
  return (
    <ScrollView
      ref={ref}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      {...rest}
      style={[
        { flex: 1, minHeight: 0, marginHorizontal: -theme.space[4], marginTop },
        Platform.OS === 'web' ? fadeMask(barHidden ? theme.layout.listFadeMaskTop : theme.layout.listFadeMask) : null,
      ]}
      contentContainerStyle={{ paddingHorizontal: padX, paddingBottom: theme.layout.tabBarClearance }}
    >
      {children}
    </ScrollView>
  );
}

/** The same fade for a FlatList. Web only: react-native-web passes mask-image through to CSS (with the -webkit- prefix). */
export function fadeMask(mask: string): ViewStyle {
  return { maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle;
}
