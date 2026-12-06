import { Pressable, View } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { focusRing } from './Button';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * One choice in a menu popup (.mf-menu__item). Menus are Popups titled with the person
 * or chat ("Sam", "Group chat") holding MenuItems in a column 12px below the title
 * (.mf-menu margin-top 12), then <Button variant="text" block label="Cancel"/> 4px below.
 *
 * Shape: a row, aligned to the top, 12px gap, paddingVertical 12, a 1px `outline` top
 * border except `first`. Icon 24px (marginTop 2). Text column: `label` as
 * <Text variant="bodyStrong">, `sub` as <Text variant="menuSub" color="onSurfaceVariant">.
 * `danger`: icon, label and sub in `error`. Role button, label "{label}. {sub}".
 *
 * Items in the frames, word for word:
 * - Profile menu (38): icons.report "Report Sam" / "Only the meshfolk team sees a
 *   report."; icons.block danger "Block Sam" / "Sam leaves your network and can't reach you."
 * - Group chat menu (41, 42): icons.viewProfile "View Agrim's profile"; icons.mute "Mute"
 *   / "No notifications from this chat."; icons.report "Report Agrim" / "Only the
 *   meshfolk team sees a report."; icons.leaveChat danger "Leave chat" / "The others see
 *   that you left. You can't rejoin."
 *
 * Used by: 38-ProfileMenu, 41-ChatMenu, 42-ChatMenuAgrim.
 */
export type MenuItemProps = {
  icon: LucideIcon;
  label: string;
  sub?: string;
  danger?: boolean;
  first?: boolean;
  onPress: () => void;
};

export function MenuItem({ icon, label, sub, danger = false, first = false, onPress }: MenuItemProps) {
  const theme = useTheme();
  const labelColor: ColorToken = danger ? 'error' : 'onSurface';
  const subColor: ColorToken = danger ? 'error' : 'onSurfaceVariant';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      style={(state) => [
        {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: theme.space[3],
          paddingVertical: theme.space[3],
          borderTopWidth: first ? 0 : 1,
          borderTopColor: theme.colors.outline,
        },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.7 : 1 },
      ]}
    >
      <View style={{ marginTop: 2 }}>
        <Icon icon={icon} color={labelColor} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" color={labelColor}>
          {label}
        </Text>
        {sub ? (
          <Text variant="menuSub" color={subColor}>
            {sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
