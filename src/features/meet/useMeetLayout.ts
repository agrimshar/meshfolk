import { useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFrameInsets } from '@/components';
import { useTheme } from '@/theme';

import { MEET_SUBTITLE, MEET_TITLE, meetLayout, type MeetLayout } from './meetLayout';

export type MeetLayoutModel = MeetLayout & {
  /** The scroll content's bottom padding: it ends 16px (space-4) above the tab bar. */
  contentBottom: number;
  /** Put on the ScrollView: the screen's height, measured. */
  onScrollLayout: (e: LayoutChangeEvent) => void;
  /** Put on the title and on the first-run line under it. */
  onTitleLayout: (e: LayoutChangeEvent) => void;
  onSubtitleLayout: (e: LayoutChangeEvent) => void;
};

/**
 * Meet's top padding, gaps and code size for this screen (meetLayout.ts), so Scan opens
 * above the tab bar. The screen's height is the window's until the scroll view is measured
 * (its height and the padding around it), so the first frame is already right on iOS and the
 * web, and an Android window that leaves out its system bars is corrected after one layout.
 * `firstRun`: the line under the title shows.
 */
export function useMeetLayout(firstRun: boolean): MeetLayoutModel {
  const theme = useTheme();
  const frame = useFrameInsets();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [screenHeight, setScreenHeight] = useState<number | null>(null);
  const [title, setTitle] = useState(MEET_TITLE);
  const [subtitle, setSubtitle] = useState(MEET_SUBTITLE);
  const { tabBar } = theme.layout;
  const clearance = theme.space[4];
  // meetLayout works in frame values: a device's taller status bar (frame.top(0)) is left out.
  const extraTop = frame.top(0);
  const layout = meetLayout({
    scanEnd: (screenHeight ?? windowHeight) - frame.bottom(tabBar.bottom) - tabBar.height - clearance - extraTop,
    header: title + (firstRun ? theme.space[2] + subtitle : 0),
    scan: theme.space[14],
    // 24 from the window's edge, and 16 under a status bar.
    minTop: Math.max(theme.space[6], insets.top + theme.space[4]) - extraTop,
    minGap: theme.space[6],
    minCode: theme.layout.meetCodeMin,
  });
  const around = frame.top(layout.top) + frame.bottom(0);
  return {
    ...layout,
    contentBottom: tabBar.bottom + tabBar.height + clearance,
    onScrollLayout: (e) => setScreenHeight(e.nativeEvent.layout.height + around),
    onTitleLayout: (e) => setTitle(Math.ceil(e.nativeEvent.layout.height)),
    onSubtitleLayout: (e) => setSubtitle(Math.ceil(e.nativeEvent.layout.height)),
  };
}
