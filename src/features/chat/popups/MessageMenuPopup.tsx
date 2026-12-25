import { View } from 'react-native';

import { Button, icons, MenuItem, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { chatCopy } from '../model';
import type { MessageMenuVM } from '../thread';

/**
 * What can be done with one message (not drawn; in the style of the chat menus). Titled with
 * who wrote it, then when: "Message from Sam", "Today, 12:41 PM". Then Open link (one for each
 * address, with its site), Copy, "View Sam's profile" (group chats) and Report message
 * (somebody else's, when `onReport` is given), then "Cancel".
 */
export type MessageMenuPopupProps = {
  visible: boolean;
  menu: MessageMenuVM;
  onClose: () => void;
  onCopy: (text: string) => void;
  onOpenLink: (url: string) => void;
  onOpenPerson: (href: string) => void;
  onReport?: (messageId: number) => void;
};

export function MessageMenuPopup({ visible, menu, onClose, onCopy, onOpenLink, onOpenPerson, onReport }: MessageMenuPopupProps) {
  const theme = useTheme();
  const { links, profile, reportId } = menu;
  const copy = chatCopy.message;
  return (
    <Popup visible={visible} onClose={onClose} title={menu.title}>
      <Text variant="bodySmall" color="onSurfaceVariant" tabular style={{ marginTop: theme.space[1] }}>
        {menu.when}
      </Text>
      <View style={{ marginTop: theme.space[3] }}>
        {links.map(({ url, host }, i) => (
          <MenuItem key={url} first={i === 0} icon={icons.openLink} label={copy.openLink} sub={host} onPress={() => onOpenLink(url)} />
        ))}
        <MenuItem first={links.length === 0} icon={icons.copy} label={copy.copy} onPress={() => onCopy(menu.text)} />
        {profile ? <MenuItem icon={icons.viewProfile} label={profile.label} onPress={() => onOpenPerson(profile.href)} /> : null}
        {reportId !== null && onReport ? (
          <MenuItem icon={icons.report} label={copy.report} sub={copy.reportSub} onPress={() => onReport(reportId)} />
        ) : null}
      </View>
      <View style={{ marginTop: theme.space[1] }}>
        <Button label={copy.cancel} variant="text" block onPress={onClose} />
      </View>
    </Popup>
  );
}
