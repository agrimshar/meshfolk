import { Keyboard, View } from 'react-native';

import { Button, Field, icons, IntroChain, Popup, SuggestionChip, Text } from '@/components';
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
 * The you, Sam, "?" chain; "Ask Sam"; the count line ("Sam knows 1 person who can help and
 * picks who to introduce."; from a profile "Sam picks who to introduce.").
 *
 * From search: the drafted message in an outlined field (rows 4), editable, with the
 * draft's pencil until it is edited; "Send to Sam" (the one filled button, light haptic).
 *
 * From a profile (fixes F23; not drawn): first a one-line field "What do you need?" (Field
 * line, with the mic when voice input is available here: brief 06), and under it, while it
 * is empty, up to 3 suggested asks (SuggestionChip wrap, a column, 8px apart, 12px under
 * the field; a tap fills the field; no AI label). Once the field has text: the drafted
 * message (as from search) 16px under it, then "Send to Sam". Return in the ask field only
 * closes the keyboard: the draft is read before anything is sent.
 *
 * At a total or daily limit (fixes F24) the line "You have 5 open requests. Cancel one to
 * ask again." or "You've reached today's limit. Try again tomorrow." sits above Send
 * (bodySmall, on-surface-variant, 16px above the button) and Send is disabled.
 *
 * Sending closes the popup and opens Inbox on Requests (the hook does both). While a send
 * is in flight, a tap on the scrim or Android back does not close it.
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
        m.showDraft ? (
          <Button
            label={m.sendLabel}
            icon={icons.send}
            block
            haptic
            loading={m.sending}
            disabled={!m.canSend && !m.sending}
            onPress={m.send}
          />
        ) : undefined
      }
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: BODY_TOP }}>
        {m.countLine}
      </Text>
      {m.fromProfile ? (
        <View style={{ marginTop: FIELD_TOP, marginBottom: m.showDraft ? 0 : theme.space[2] }}>
          <Field
            variant="line"
            value={m.ask}
            onChangeText={m.setAsk}
            accessibilityLabel={m.askLabel}
            placeholder={m.askPlaceholder}
            speech={m.speech}
            autoCapitalize="sentences"
            returnKeyType="done"
            onSubmitEditing={() => Keyboard.dismiss()}
          />
          {m.chips.length > 0 ? (
            <View style={{ marginTop: theme.space[3], gap: theme.space[2] }}>
              {m.chips.map((chip) => (
                <SuggestionChip key={chip} label={chip} wrap onPress={() => m.pickChip(chip)} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {m.showDraft ? (
        <View style={{ marginTop: m.fromProfile ? theme.space[4] : FIELD_TOP, marginBottom: theme.space[4] }}>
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
          {m.limitLine ? (
            <Text
              variant="bodySmall"
              color="onSurfaceVariant"
              accessibilityLiveRegion="polite"
              style={{ marginTop: theme.space[4] }}
            >
              {m.limitLine}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Popup>
  );
}
