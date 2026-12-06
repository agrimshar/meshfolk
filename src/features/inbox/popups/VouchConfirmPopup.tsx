import { View } from 'react-native';

import { Avatar, Button, Field, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useVouchConfirm } from '../hooks';

/**
 * Vouch: confirm (23-VouchConfirm; fixes F26: 1 to 3 people). Opens from "Vouch for Agrim"
 * on the mutual's card, for everyone picked there.
 *
 * Built on Popup, not ConfirmPopup: the frame puts 16px under the body and 24px under the
 * note (ConfirmPopup's body keeps Popup's 24px). Title, body, then one drafted note per
 * person in pick order (Field "draft": tinted until its first keystroke, rows 2), then
 * "Vouch for Agrim" (primary, light haptic) and "Not yet". One person: exactly frame 23.
 * Several: each note has the person's face (Avatar sm) and name (bodyStrong) 8px above it,
 * and 16px between one note and the next name. The notes are not focused on open: most
 * people send the drafts, and the keyboard would cover the button. A tall card scrolls
 * (Popup).
 */
export type VouchConfirmPopupProps = {
  visible: boolean;
  requestId: string;
  candidateIds: readonly string[];
  onClose: () => void;
};

export function VouchConfirmPopup({ visible, requestId, candidateIds, onClose }: VouchConfirmPopupProps) {
  const theme = useTheme();
  const m = useVouchConfirm({ requestId, candidateIds, onClose });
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
      <View style={{ marginBottom: theme.space[6], gap: theme.space[4] }}>
        {m.notes.map((n) => (
          <View key={n.id} style={{ gap: theme.space[2] }}>
            {m.showNames ? (
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
                // The field's own label names the person; this row is for the eye.
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                aria-hidden
              >
                <Avatar face={n.face} size="sm" />
                <Text variant="bodyStrong">{n.firstName}</Text>
              </View>
            ) : null}
            <Field
              variant="draft"
              drafted={n.drafted}
              value={n.note}
              onChangeText={n.setNote}
              accessibilityLabel={n.fieldLabel}
              multiline
              rows={2}
              autoCapitalize="sentences"
            />
          </View>
        ))}
      </View>
    </Popup>
  );
}
