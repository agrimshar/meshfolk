import { View } from 'react-native';

import { icons, MenuItem, Popup } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';
import { MenuFoot } from './MenuFoot';

export type DirectChatMenuPopupProps = {
  visible: boolean;
  menu: NonNullable<ChatModel['directMenu']>;
  onClose: () => void;
};

/**
 * The direct chat menu (fixes handoff F14; not drawn), in the style of the profile menu (38):
 * titled with the person's first name, then in this order: "View Sam's profile" and "Remove from
 * network" (only while Sam is in my network) around Mute or Unmute, "Report Sam", "Block Sam"
 * (danger), "Delete chat" (danger), then "Cancel".
 * Each of the last four hands over to its own popup: this one leaves first, then the next one
 * arrives (usePopupSwitch in ChatPopups). A failed mute shows its line under the items and the
 * popup stays.
 */
export function DirectChatMenuPopup({ visible, menu, onClose }: DirectChatMenuPopupProps) {
  const { space } = useTheme();
  const { viewProfileLabel: profile, mute, remove, report, block } = menu;
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <View style={{ marginTop: space[3] }}>
        {profile ? <MenuItem first icon={icons.viewProfile} label={profile} onPress={menu.viewProfile} /> : null}
        <MenuItem first={!profile} icon={menu.muted ? icons.unmute : icons.mute} {...mute} onPress={menu.toggleMute} />
        {remove ? <MenuItem icon={icons.removeConnection} {...remove} onPress={menu.openRemove} /> : null}
        <MenuItem icon={icons.report} {...report} onPress={menu.openReport} />
        <MenuItem danger icon={icons.block} {...block} onPress={menu.openBlock} />
        <MenuItem danger icon={icons.deleteChat} label={menu.deleteLabel} onPress={menu.openDelete} />
      </View>
      <MenuFoot error={menu.error} cancelLabel={menu.cancelLabel} onClose={onClose} />
    </Popup>
  );
}
