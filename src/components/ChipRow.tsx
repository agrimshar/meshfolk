import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

/**
 * A wrapping row of chips (.mf-chips): flexDirection row, flexWrap wrap, 8px gap
 * (space-2) both ways. `align` center only on the Introduced contact screen (27, 34).
 * Lines of chips are 12px apart (rowGap), so the 48px targets of 36px chips never overlap.
 *
 * Used by: 04-OnbTags, 10-SearchDirect, 11-PersonSheet, 12-PersonFromPeople, 14-Tags,
 * 17-Connected, 19-SearchIntro, 20-AskSheet, 27-IntroProfile, 34-IntroPriya,
 * 38-ProfileMenu, 39-ReportSheet, 40-BlockConfirm, 43-AvatarPicker, 44-AddTag,
 * 45-EditSentence, 53-SearchDirectDark, 55-ConnectedDark, 60-PersonSheetDark,
 * 61-AskSheetDark, 62-TagsDark, 63-IntroProfileDark.
 */
export type ChipRowProps = {
  children: ReactNode;
  /** @default 'start' */
  align?: 'start' | 'center';
  /** Margins only (search results: marginTop 12, marginHorizontal 4). */
  style?: StyleProp<ViewStyle>;
};

export function ChipRow({ children, align = 'start', style }: ChipRowProps): ReactNode {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: theme.space[2],
          rowGap: theme.space[3],
          justifyContent: align === 'center' ? 'center' : 'flex-start',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
