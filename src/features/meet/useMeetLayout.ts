import { useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFrameInsets } from '@/components';
import { useFontScale, useTheme, type TextVariant } from '@/theme';

import { MEET_SUBTITLE, MEET_TITLE, meetLayout } from './meetLayout';

/** A window shorter than this gives the top padding to the code. */
const SHORT = 700;
/** "Meet your first person." keeps to one line: the title that fits the width (display from the frame's 390). */
const TITLE_FOR = [
  [360, 'popupTitle'],
  [385, 'screenTitle'],
] as const;
/** From this text size on, room is short. */
const LARGE_TEXT = 1.3;

export type MeetLayoutModel = {
  /** Screen `top`. */
  top: number;
  title: TextVariant;
  largeText: boolean;
  /** Large text in a short window: the title alone, so that the code is in view. */
  titleOnly: boolean;
  /** The code's side. */
  code: number;
  scrolls: boolean;
  /** Under Scan: it ends 16px above the tab bar. */
  footBottom: number;
  onRoomLayout: (e: LayoutChangeEvent) => void;
  onTitleLayout: (e: LayoutChangeEvent) => void;
  onSubtitleLayout: (e: LayoutChangeEvent) => void;
};

/**
 * Meet's measures for this window (meetLayout.ts). `foot`: what stands under the code besides the
 * padding, before it is measured, so that the first frame is right already.
 */
export function useMeetLayout({ subtitle: hasSubtitle, foot }: { subtitle: boolean; foot: number }): MeetLayoutModel {
  const theme = useTheme();
  const frame = useFrameInsets();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const largeText = useFontScale() > LARGE_TEXT;
  const titleOnly = largeText && window.height < SHORT;
  const [room, setRoom] = useState<number | null>(null);
  const [titleHeight, setTitleHeight] = useState(MEET_TITLE);
  const [subtitle, setSubtitle] = useState(MEET_SUBTITLE);
  const { tabBar } = theme.layout;
  const footBottom = frame.bottom(tabBar.bottom) + tabBar.height + theme.space[4];
  // 24 from the window's edge at least, and 16 under a status bar.
  const top = window.height < SHORT ? Math.max(theme.space[6], insets.top + theme.space[4]) - frame.top(0) : 56;
  const width = Math.min(window.width, theme.layout.phoneColumn) - 2 * theme.space[6] - frame.left - frame.right;
  return {
    ...meetLayout({
      width,
      room: room ?? window.height - frame.top(top) - footBottom - foot,
      header: titleHeight + (hasSubtitle && !titleOnly ? theme.space[2] + subtitle : 0),
      minCode: theme.layout.meetCodeMin,
    }),
    top,
    title: TITLE_FOR.find(([below]) => window.width < below)?.[1] ?? 'display',
    largeText,
    titleOnly,
    footBottom,
    onRoomLayout: (e) => setRoom(Math.floor(e.nativeEvent.layout.height)),
    onTitleLayout: (e) => setTitleHeight(Math.ceil(e.nativeEvent.layout.height)),
    onSubtitleLayout: (e) => setSubtitle(Math.ceil(e.nativeEvent.layout.height)),
  };
}
