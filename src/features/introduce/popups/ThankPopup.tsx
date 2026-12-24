import { View } from 'react-native';

import { Button, Field, Popup } from '@/components';
import { useTheme } from '@/theme';

import type { Thankable } from '../madeModel';
import { useThank } from '../useThanks';

/**
 * "Thank Sam": the message, ready to send or to change, where it goes, and the way out: "Not now"
 * from the next step on Network (`ask_now: true`), "Cancel" from the menu of the group chat. Mount it
 * only while it is open (usePopupSwitch), with the same `thanks` until it has left.
 */
export function ThankPopup({ visible, thanks, onClose }: { visible: boolean; thanks: Thankable; onClose: () => void }) {
  const { space } = useTheme();
  const m = useThank(thanks, onClose);
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.copy.thank}
      body={m.copy.body}
      error={m.error}
      dismissable={!m.sending}
      actions={
        <>
          <Button label={m.copy.send} block loading={m.sending} disabled={!m.canSend} onPress={m.send} />
          <Button label={thanks.ask_now ? m.copy.notNow : m.copy.cancel} variant="text" block disabled={m.sending} onPress={m.notNow} />
        </>
      }
    >
      <View style={{ marginBottom: space[6] }}>
        <Field
          variant="line"
          value={m.text}
          onChangeText={m.setText}
          accessibilityLabel={m.copy.fieldLabel}
          maxLength={m.maxLength}
          multiline
          rows={3}
        />
      </View>
    </Popup>
  );
}
