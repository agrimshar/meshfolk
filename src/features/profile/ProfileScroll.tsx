import type { ReactNode, Ref } from 'react';
import { ScrollView, type ScrollViewInstance, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';

import { PaperBand, useFrameInsets } from '@/components';
import { useTheme } from '@/theme';

/** The three profile screens are drawn with <Screen top={56}> and the default 16px sides. */
const SCREEN_TOP = 56;

/**
 * The scrolling sheet of a profile screen (Your profile, Connection profile, Introduced
 * contact): the torn PaperBand, the header and the content, in that order, in one scroll
 * view. They move together, so nothing stays at the top while the screen scrolls (owner,
 * 2026-12-06: the header is not sticky).
 *
 * Use it as a child of <Screen top={56}> with the default side padding. It is full bleed:
 * negative margins cancel Screen's top and side padding, and the same padding sits inside
 * the scroll. So the band reaches both edges and the top of the screen, and the scrolled
 * sheet is cut at the screen's top edge, not at a line under the status bar. Things pinned
 * under it (the buttons of a contact's profile) stay children of Screen, after it.
 *
 * - `tearY`: PaperBand's tearY, measured from the top of the screen as before (the sheet
 *   starts there at rest).
 * - `header`: the screen's top row (ScreenHeader or its own). First in the Tab order.
 * - `contentContainerStyle`: added to the content (Your profile: flexGrow 1 and the 32px
 *   under the foot).
 * - `ref`: the scroll view, to bring a field above the keyboard.
 * - `watch`: what useMoreBelow listens to.
 */
export function ProfileScroll({
  tearY,
  header,
  children,
  contentContainerStyle,
  ref,
  watch,
}: {
  tearY: number;
  header: ReactNode;
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  ref?: Ref<ScrollViewInstance>;
  watch?: Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'onContentSizeChange' | 'scrollEventThrottle'>;
}) {
  const { space } = useTheme();
  const frame = useFrameInsets();
  const top = frame.top(SCREEN_TOP);
  const left = space[4] + frame.left;
  const right = space[4] + frame.right;
  return (
    <ScrollView
      ref={ref}
      {...watch}
      automaticallyAdjustKeyboardInsets
      style={{ flex: 1, marginTop: -top, marginLeft: -left, marginRight: -right }}
      contentContainerStyle={[{ paddingTop: top, paddingLeft: left, paddingRight: right }, contentContainerStyle]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <PaperBand tearY={tearY} />
      {header}
      {children}
    </ScrollView>
  );
}
