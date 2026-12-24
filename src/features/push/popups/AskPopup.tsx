import { View } from 'react-native';

import { Button, Figure, Popup } from '@/components';
import { useTheme } from '@/theme';

import { askCopy } from '../model';

export type AskPopupProps = { visible: boolean; onAccept: () => void; onDecline: () => void };

/**
 * "Hear when you are needed": our words before the system's question, which iOS asks only once.
 * The bell scene (120), the title, what a push says and what a lock screen never shows, then "Turn
 * on notifications" (the filled button; the system asks next) and "Not now". Every way out but the
 * first is a no, and it does not ask again: Settings has the same switch.
 */
export function AskPopup({ visible, onAccept, onDecline }: AskPopupProps) {
  const { space } = useTheme();
  return (
    <Popup
      visible={visible}
      onClose={onDecline}
      title={askCopy.title}
      body={askCopy.body}
      header={
        <View style={{ alignItems: 'center', marginBottom: space[4] }}>
          <Figure scene="bell" height={120} />
        </View>
      }
      actions={
        <>
          <Button label={askCopy.yes} block onPress={onAccept} />
          <Button label={askCopy.no} variant="text" block onPress={onDecline} />
        </>
      }
    />
  );
}
