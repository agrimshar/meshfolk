import { View } from 'react-native';

import { Button, icons, MenuItem, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';

/**
 * The direct chat menu (fixes handoff F14; not drawn), in the style of the profile menu (38)
 * and the group chat menu (41): titled with the person's first name, the items 12px below the
 * title (.mf-menu), then "Cancel" as a text button 4px below. In this order:
 * - "View Sam's profile" (icons.viewProfile), only while Sam is in my network;
 * - "Mute" / "Unmute" (icons.mute / icons.unmute) with its line; no popup after it;
 * - "Remove from network" (icons.removeConnection, "Quietly, without blocking."), only while
 *   Sam is in my network (F20);
 * - "Report Sam" (icons.report, "Only the meshfolk team sees a report.");
 * - "Block Sam" (icons.block, danger, "Sam leaves your network and can't reach you.");
 * - "Delete chat" (icons.deleteChat, danger, no line).
 * Each of the last four hands over to its own popup (Remove, Report, Block, Delete chat):
 * this one leaves first, then the next one arrives (usePopupSwitch in ChatPopups). A failed
 * mute shows its line under the items and the popup stays.
 */
export type DirectChatMenuPopupProps = {
  visible: boolean;
  menu: NonNullable<ChatModel['directMenu']>;
  onClose: () => void;
};

export function DirectChatMenuPopup({ visible, menu, onClose }: DirectChatMenuPopupProps) {
  const theme = useTheme();
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <View style={{ marginTop: theme.space[3] }}>
        {menu.viewProfileLabel ? (
          <MenuItem first icon={icons.viewProfile} label={menu.viewProfileLabel} onPress={menu.viewProfile} />
        ) : null}
        <MenuItem
          first={!menu.viewProfileLabel}
          icon={menu.muted ? icons.unmute : icons.mute}
          label={menu.muteLabel}
          sub={menu.muteSub}
          onPress={menu.toggleMute}
        />
        {menu.remove ? (
          <MenuItem
            icon={icons.removeConnection}
            label={menu.remove.label}
            sub={menu.remove.sub}
            onPress={menu.openRemove}
          />
        ) : null}
        <MenuItem icon={icons.report} label={menu.report.label} sub={menu.report.sub} onPress={menu.openReport} />
        <MenuItem danger icon={icons.block} label={menu.block.label} sub={menu.block.sub} onPress={menu.openBlock} />
        <MenuItem danger icon={icons.deleteChat} label={menu.deleteLabel} onPress={menu.openDelete} />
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
