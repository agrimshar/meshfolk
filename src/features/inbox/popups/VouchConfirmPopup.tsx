import { View } from 'react-native';

import { Button, Field, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useVouchConfirm } from '../hooks';

/**
 * Vouch: confirm (23-VouchConfirm). Opens from Vouch on a candidate row of the mutual's card.
 *
 * Built on Popup, not ConfirmPopup: the frame puts 16px under the body and 24px under the
 * note (ConfirmPopup's body keeps Popup's 24px). Title, body, the drafted note (Field
 * "draft": tinted until the first keystroke), then "Vouch for Agrim" (primary, light haptic)
 * and "Not yet". The note is not focused on open: most people send the draft, and the
 * keyboard would cover the button.
 */
export type VouchConfirmPopupProps = {
  visible: boolean;
  requestId: string;
  candidateId: string;
  onClose: () => void;
};

export function VouchConfirmPopup({ visible, requestId, candidateId, onClose }: VouchConfirmPopupProps) {
  const theme = useTheme();
  const m = useVouchConfirm({ requestId, candidateId, onClose });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      actions={
        <>
          <Button label={m.confirmLabel} block haptic disabled={!m.canConfirm} onPress={m.confirm} />
          <Button label={m.cancelLabel} variant="text" block onPress={onClose} />
        </>
      }
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2], marginBottom: theme.space[4] }}>
        {m.body}
      </Text>
      <View style={{ marginBottom: theme.space[6] }}>
        <Field
          variant="draft"
          drafted={m.drafted}
          value={m.note}
          onChangeText={m.setNote}
          accessibilityLabel={m.fieldLabel}
          multiline
          rows={2}
          autoCapitalize="sentences"
        />
      </View>
    </Popup>
  );
}
