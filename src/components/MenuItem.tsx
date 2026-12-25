import { View } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * One choice in a menu popup (.mf-menu__item). Menus are Popups titled with the person
 * or chat ("Sam", "Group chat") holding MenuItems in a column 12px below the title
 * (.mf-menu margin-top 12), then <Button variant="text" block label="Cancel"/> 4px below.
 *
 * Shape: paddingVertical 12, a 1px `outline` top border except `first`. A row, 12px gap: the
 * icon (24px) level with `label` as <Text variant="bodyStrong">; under the label, `sub` as
 * <Text variant="menuSub" color="onSurfaceVariant">. Both wrap, and the row grows with them.
 * `danger`: icon, label and sub in `danger`. Pressed: a wash behind the row. Role button,
 * label "{label}. {sub}".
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
  const { colors, icon: iconTokens, layout, space, stroke } = useTheme();
  const labelColor: ColorToken = danger ? 'danger' : 'onSurface';
  const subColor: ColorToken = danger ? 'danger' : 'onSurfaceVariant';

  return (
    <Touchable
      onPress={onPress}
      feedback="row"
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      style={{
        minHeight: layout.minTouch,
        paddingVertical: space[3],
        borderTopWidth: first ? 0 : stroke.hairline,
        borderTopColor: colors.outline,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Icon icon={icon} color={labelColor} />
        <Text variant="bodyStrong" color={labelColor} style={{ flex: 1 }}>
          {label}
        </Text>
      </View>
      {sub ? (
        <Text variant="menuSub" color={subColor} style={{ marginLeft: iconTokens.size.md + space[3] }}>
          {sub}
        </Text>
      ) : null}
    </Touchable>
  );
}
