import { View } from 'react-native';

import { Button, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { chatCopy } from '../model';

/**
 * Before a link in a message opens (not drawn): the whole address, never shortened and never
 * loaded, right under the title, so it is on screen at any text size. "Open link" hands it to
 * the browser.
 */
export type OpenLinkPopupProps = {
  visible: boolean;
  url: string;
  onClose: () => void;
  onOpen: (url: string) => void;
};

export function OpenLinkPopup({ visible, url, onClose, onOpen }: OpenLinkPopupProps) {
  const theme = useTheme();
  const copy = chatCopy.link;
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={copy.title}
      actions={
        <>
          <Button label={copy.confirm} block onPress={() => onOpen(url)} />
          <Button label={copy.cancel} variant="text" block onPress={onClose} />
        </>
      }
    >
      <View
        style={{
          marginTop: theme.space[3],
          paddingVertical: theme.space[3],
          paddingHorizontal: theme.space[4],
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.surfaceContainerHigh,
        }}
      >
        <Text variant="body" selectable>
          {url}
        </Text>
      </View>
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[3], marginBottom: theme.space[5] }}>
        {copy.body}
      </Text>
    </Popup>
  );
}
