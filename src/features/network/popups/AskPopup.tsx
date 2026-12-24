import { View } from 'react-native';

import { Button, Field, icons, IntroChain, Popup, StatusText, SuggestionChip, Text } from '@/components';
import { useTheme } from '@/theme';

import type { AskTarget } from '../askModel';
import { useAskPopup } from '../useAsk';

export type AskPopupProps = {
  visible: boolean;
  /** Who to ask. Keep the last target while the popup closes, so its exit still shows it. */
  target: AskTarget | null;
  onClose: () => void;
};

/**
 * "Ask Sam, or someone Sam knows": one field, who will read it, "Send to Sam" (the one filled
 * button). Opens from a search result, from a person's page and from "Ask someone else". While the
 * field is empty two real asks stand under it as chips; a tap puts one in the field. A limit of
 * mine holds Send and says why.
 */
export function AskPopup({ visible, target, onClose }: AskPopupProps) {
  const theme = useTheme();
  const m = useAskPopup(target, { onClose });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      header={<IntroChain {...m.chain} />}
      dismissable={!m.sending}
      error={m.error}
      actions={
        <Button
          label={m.sendLabel}
          icon={icons.send}
          block
          loading={m.sending}
          disabled={!m.canSend && !m.sending}
          onPress={m.send}
        />
      }
    >
      <View style={{ marginTop: theme.space[4], marginBottom: theme.space[6], gap: theme.space[3] }}>
        <Field
          variant="line"
          drafted={m.drafted}
          multiline
          rows={3}
          value={m.message}
          onChangeText={m.setMessage}
          accessibilityLabel={m.fieldLabel}
          placeholder={m.placeholder}
          speech={m.speech ?? undefined}
          autoCapitalize="sentences"
        />
        {m.examples.map((example) => (
          <SuggestionChip key={example} label={example} onPress={() => m.pickExample(example)} />
        ))}
        <Text variant="bodySmall" color="onSurfaceVariant">
          {m.whoSees}
        </Text>
        <StatusText tone="caution">{m.limitLine}</StatusText>
      </View>
    </Popup>
  );
}
