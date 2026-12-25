import type { ReactNode, Ref } from 'react';
import { Platform, ScrollView, type ScrollViewInstance, type ScrollViewProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { useClearOfToast } from './toastPlace';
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
 *   row rests fully above the bar; more while a toast stands over the bar.
 * - Fade (web only): a mask at both ends (theme.layout.threadFadeMask). Native: no fade; the glass bar is
 *   enough.
 * - Web: a control reached with Tab is scrolled clear of the bar and of the fade (useTabListEdges).
 * - showsVerticalScrollIndicator false. keyboardShouldPersistTaps "handled".
 * - All other ScrollView props pass through (refreshControl, onScroll).
 * - `ref` reaches the React Native ScrollView (scrollTo, scrollToEnd). React 19: a plain prop.
 * For a list longer than about 50 rows use a FlatList with the same margins and padding and
 * `useTabListEdges()` in its style instead (All people with many people, Chats).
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
  const { ends, paddingBottom } = useTabListEdges();
  return (
    <ScrollView
      ref={ref}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      {...rest}
      style={[
        { flex: 1, minHeight: 0, marginHorizontal: -theme.space[4], marginTop },
        ends,
      ]}
      contentContainerStyle={{ paddingHorizontal: padX, paddingBottom }}
    >
      {children}
    </ScrollView>
  );
}

/**
 * The two ends of a list that scrolls under the tab bar, for a FlatList too: `ends` for its style,
 * `paddingBottom` for its content, so the last row rests above the bar, or above a toast while one
 * shows. Web: it fades out before both, and the browser scrolls a control that takes the keyboard
 * focus clear of them. While iOS Safari's keyboard is up the bar is hidden (TabBar), so the list has
 * no foot to fade into.
 */
export function useTabListEdges(): { ends: ViewStyle | null; paddingBottom: number } {
  const { layout, space } = useTheme();
  const barHidden = useWebKeyboardInset() > 0;
  const foot = useClearOfToast(barHidden ? 0 : layout.tabBar.bottom + layout.tabBar.height);
  const paddingBottom = Math.max(layout.tabBarClearance, foot + space[10]);
  if (Platform.OS !== 'web') return { ends: null, paddingBottom };
  const ends = {
    ...fadeMask(foot > 0 ? layout.threadFadeMask(foot + space[6], foot) : layout.listFadeMaskTop),
    // react-native-web passes both through to CSS; React Native has no such style.
    scrollPaddingTop: space[4],
    scrollPaddingBottom: foot > 0 ? foot + space[10] : 0,
  } as ViewStyle;
  return { ends, paddingBottom };
}

/** A mask as a style. Web only: react-native-web passes mask-image through to CSS (with the -webkit- prefix). */
export function fadeMask(mask: string): ViewStyle {
  return { maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle;
}
