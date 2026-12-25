import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * A caption with a small leading icon: a row, 6px gap, centred, icon 18px and
 * <Text variant="caption" color="onSurfaceVariant">. Margins as drawn: 16px top, 8px
 * left and right (under search results).
 *
 * The one use: icons.private, "Names stay private. Your connection picks who to introduce."
 * under every search result card.
 *
 * Used by: 10-SearchDirect, 19-SearchIntro, 20-AskSheet, 53-SearchDirectDark,
 * 61-AskSheetDark.
 */
export type IconCaptionProps = {
  icon: LucideIcon;
  text: string;
};

export function IconCaption({ icon, text }: IconCaptionProps) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: GAP,
        marginTop: theme.space[4],
        marginHorizontal: theme.space[2],
      }}
    >
      <Icon icon={icon} size="sm" color="onSurfaceVariant" />
      <Text variant="caption" color="onSurfaceVariant" style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/** Gap between icon and text: 6px as drawn (there is no 6px space token). */
const GAP = 6;
