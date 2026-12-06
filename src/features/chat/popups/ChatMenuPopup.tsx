import { View } from 'react-native';

import { Button, icons, MenuItem, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';

/**
 * The group chat menu (41-ChatMenu, 42-ChatMenuAgrim). Opens from More in the group chat
 * header. "Group chat", then four items 12px below the title (.mf-menu): View profile,
 * Mute (Unmute once muted), Report, Leave chat (danger); then "Cancel" as a text button
 * 4px below. Every action and word comes from useChat().menu.
 *
 * A failed mute shows its line under the items (not drawn; the popup stays open).
 */
export type ChatMenuPopupProps = {
  visible: boolean;
  menu: NonNullable<ChatModel['menu']>;
  onClose: () => void;
};

export function ChatMenuPopup({ visible, menu, onClose }: ChatMenuPopupProps) {
  const theme = useTheme();
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <View style={{ marginTop: theme.space[3] }}>
        <MenuItem first icon={icons.viewProfile} label={menu.viewProfileLabel} onPress={menu.viewProfile} />
        <MenuItem
          icon={menu.muted ? icons.unmute : icons.mute}
          label={menu.muteLabel}
          sub={menu.muteSub}
          onPress={menu.toggleMute}
        />
        <MenuItem icon={icons.report} label={menu.reportLabel} sub={menu.reportSub} onPress={menu.openReport} />
        <MenuItem danger icon={icons.leaveChat} label={menu.leaveLabel} sub={menu.leaveSub} onPress={menu.openLeave} />
      </View>
      {menu.error ? (
        <Text
          variant="caption"
          color="error"
          align="center"
          accessibilityRole="alert"
          style={{ marginTop: theme.space[2] }}
        >
          {menu.error}
        </Text>
      ) : null}
      <View style={{ marginTop: theme.space[1] }}>
        <Button label={menu.cancelLabel} variant="text" block onPress={onClose} />
      </View>
    </Popup>
  );
}
