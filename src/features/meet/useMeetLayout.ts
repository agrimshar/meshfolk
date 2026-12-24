import { useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFrameInsets } from '@/components';
import { useFontScale, useTheme, type TextVariant } from '@/theme';

import { MEET_SUBTITLE, MEET_TITLE, meetLayout } from './meetLayout';

/** A window shorter than this gives the top padding to the code. */
const SHORT = 700;
/** Shorter than this, the line under the title is the short one. */
const FEW_WORDS = 600;
/** "Meet your first person." keeps to one line: the title that fits the width (display from the frame's 390). */
const TITLE_FOR = [
  [360, 'popupTitle'],
  [385, 'screenTitle'],
] as const;
/** From this text size on, a line takes its room only while it has something to say. */
const LARGE_TEXT = 1.3;
/** "Scan" with its icon and padding. */
const SCAN_WIDTH = 120;

export type MeetLayoutModel = {
  /** Screen `top`. */
  top: number;
  title: TextVariant;
  largeText: boolean;
  /** Room for the short line under the title only. */
  fewWords: boolean;
  /** The code's side. */
  code: number;
  /** Where Scan is: at the foot of the screen, or in the page, which then scrolls with the code first. */
  scan: 'foot' | 'beside' | 'under';
  /** Under Scan: it ends 16px above the tab bar. */
  footBottom: number;
  onColumnLayout: (e: LayoutChangeEvent) => void;
  onFootLayout: (e: LayoutChangeEvent) => void;
  onTitleLayout: (e: LayoutChangeEvent) => void;
  onSubtitleLayout: (e: LayoutChangeEvent) => void;
};

/**
 * Meet's measures for this window (meetLayout.ts). `foot`: Scan and the line over it before they are
 * measured, so that the first frame is right already.
 */
export function useMeetLayout({ subtitle: hasSubtitle, foot: usualFoot }: { subtitle: boolean; foot: number }): MeetLayoutModel {
  const theme = useTheme();
  const frame = useFrameInsets();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const fontScale = useFontScale();
  const largeText = fontScale > LARGE_TEXT;
  const short = window.height < SHORT;
  const [column, setColumn] = useState<number | null>(null);
  const [foot, setFoot] = useState<number | null>(null);
  const [titleHeight, setTitleHeight] = useState(MEET_TITLE);
  const [subtitle, setSubtitle] = useState(MEET_SUBTITLE);
  const { tabBar } = theme.layout;
  const footBottom = frame.bottom(tabBar.bottom) + tabBar.height + theme.space[4];
  // 24 from the window's edge at least, and 16 under a status bar.
  const top = short ? Math.max(theme.space[6], insets.top + theme.space[4]) - frame.top(0) : 56;
  const width = Math.min(window.width, theme.layout.phoneColumn) - 2 * theme.space[6] - frame.left - frame.right;
  return {
    ...meetLayout({
      width,
      height: column ?? window.height - frame.top(top),
      header: titleHeight + (hasSubtitle ? theme.space[2] + subtitle : 0),
      foot: foot ?? usualFoot,
      footBottom,
      minCode: theme.layout.meetCodeMin,
      scanWidth: SCAN_WIDTH * fontScale,
    }),
    top,
    title: TITLE_FOR.find(([below]) => window.width < below)?.[1] ?? 'display',
    largeText,
    fewWords: window.height < FEW_WORDS,
    footBottom,
    onColumnLayout: (e) => setColumn(Math.floor(e.nativeEvent.layout.height)),
    onFootLayout: (e) => setFoot(Math.ceil(e.nativeEvent.layout.height)),
    onTitleLayout: (e) => setTitleHeight(Math.ceil(e.nativeEvent.layout.height)),
    onSubtitleLayout: (e) => setSubtitle(Math.ceil(e.nativeEvent.layout.height)),
  };
}
