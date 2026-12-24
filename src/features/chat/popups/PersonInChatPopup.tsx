import { View } from 'react-native';

import { icons, MenuItem, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';
import { MenuFoot } from './MenuFoot';

export type PersonInChatPopupProps = {
  visible: boolean;
  menu: NonNullable<ChatModel['personMenu']>;
  onClose: () => void;
};

/**
 * Somebody in a group chat who is not in my network (not drawn): there is no profile to open, and
 * I can still report and block them. Opens from their row in "People in this chat". Their name,
 * "You're not connected." (or "Blocked"), "Report Priya", "Block Priya" (danger), "Cancel".
 */
export function PersonInChatPopup({ visible, menu, onClose }: PersonInChatPopupProps) {
  const { space } = useTheme();
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <Text color="onSurfaceVariant" style={{ marginTop: space[1] }}>
        {menu.line}
      </Text>
      <View style={{ marginTop: space[2] }}>
        <MenuItem first icon={icons.report} {...menu.report} onPress={menu.openReport} />
        {menu.block ? <MenuItem danger icon={icons.block} {...menu.block} onPress={menu.openBlock} /> : null}
      </View>
      <MenuFoot cancelLabel={menu.cancelLabel} onClose={onClose} />
    </Popup>
  );
}
