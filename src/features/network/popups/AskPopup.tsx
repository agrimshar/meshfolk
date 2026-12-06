import { View } from 'react-native';

import { Button, Field, icons, IntroChain, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useAskPopup, type AskTarget } from '../hooks';

export type AskPopupProps = {
  visible: boolean;
  /** Who to ask. Keep the last target while the popup closes, so its exit still shows it. */
  target: AskTarget | null;
  onClose: () => void;
};

/** AskSheet.html: 6px between the title and the count line, 20px above the field. No tokens for these. */
const BODY_TOP = 6;
const FIELD_TOP = 20;

/**
 * Ask for an introduction (20-AskSheet, 61-AskSheetDark). Opens from a search result's
 * "Ask Sam" pill and from a Connection profile's "Ask Sam for help".
 *
 * The you, Sam, "?" chain; "Ask Sam"; the count line; the drafted message in an outlined
 * field (rows 4), editable, with the draft's pencil until it is edited; "Send to Sam" (the
 * one filled button, light haptic). Sending
 * closes the popup and opens Inbox on Requests (the hook does both). While a send is in
 * flight, a tap on the scrim or Android back does not close it.
 */
export function AskPopup({ visible, target, onClose }: AskPopupProps) {
  const theme = useTheme();
  const m = useAskPopup(target, { onClose });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      titleSize="lg"
      header={<IntroChain {...m.chain} />}
      dismissable={!m.sending}
      actions={
        <Button
          label={m.sendLabel}
          icon={icons.send}
          block
          haptic
          loading={m.sending}
          disabled={!m.canSend && !m.sending}
          onPress={m.send}
        />
      }
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: BODY_TOP }}>
        {m.countLine}
      </Text>
      <View style={{ marginTop: FIELD_TOP, marginBottom: theme.space[4] }}>
        <Field
          variant="line"
          drafted={m.drafted}
          multiline
          rows={4}
          value={m.message}
          onChangeText={m.setMessage}
          accessibilityLabel={m.fieldLabel}
          placeholder={m.placeholder}
          error={m.error ?? undefined}
        />
      </View>
    </Popup>
  );
}
