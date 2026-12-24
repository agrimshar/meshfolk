import { View } from 'react-native';

import { icons, MenuItem, Popup } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';
import { MenuFoot } from './MenuFoot';

export type ChatMenuPopupProps = {
  visible: boolean;
  menu: NonNullable<ChatModel['menu']>;
  onClose: () => void;
};

/**
 * The group chat menu (41-ChatMenu, 42-ChatMenuAgrim). Opens from More in the header. "Group chat",
 * then the items 12px below the title: "People in this chat", "Thank Sam" (while I have not), Mute or Unmute, Report and Block
 * (danger) for the person this chat introduced, Leave chat (danger); then "Cancel". Order, words
 * and actions are useChat().menu (groupMenu in model.ts). A failed mute shows its line under the
 * items and the popup stays.
 */
export function ChatMenuPopup({ visible, menu, onClose }: ChatMenuPopupProps) {
  const { space } = useTheme();
  const { people, mute, report, block, leave } = menu;
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <View style={{ marginTop: space[3] }}>
        {people ? <MenuItem first icon={icons.people} label={people} onPress={menu.openPeople} /> : null}
        {menu.thank ? <MenuItem first={!people} icon={icons.introduce} {...menu.thank} /> : null}
        <MenuItem first={!people && !menu.thank} icon={menu.muted ? icons.unmute : icons.mute} {...mute} onPress={menu.toggleMute} />
        <MenuItem icon={icons.report} {...report} onPress={menu.openReport} />
        {block ? <MenuItem danger icon={icons.block} {...block} onPress={menu.openBlock} /> : null}
        <MenuItem danger icon={icons.leaveChat} {...leave} onPress={menu.openLeave} />
      </View>
      <MenuFoot error={menu.error} cancelLabel={menu.cancelLabel} onClose={onClose} />
    </Popup>
  );
}
