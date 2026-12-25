import { View } from 'react-native';

import { Button, Field, Popup } from '@/components';
import { useTheme } from '@/theme';

import { useEditSentence } from '../me/hooks';

export type EditSentencePopupProps = {
  visible: boolean;
  onClose: () => void;
};

/** EditSentence.html: 20px above the actions. No token for it. */
const ACTIONS_TOP = 20;

/**
 * Edit your sentence (45-EditSentence). Opens from the sentence card on Your profile.
 *
 * "What can people come to you for?", the sentence in an outlined field (rows 3, grows
 * with the text), the hint and the "68 / 120" counter under it, then "Save" (the one
 * filled button). The field stops at 120 characters and turns line breaks into spaces
 * (useEditSentence). Saving shows the new sentence on Your profile at once and closes;
 * an empty sentence clears it. Mount it only while it is open (usePopupSwitch), so an
 * edit that was not saved is forgotten.
 *
 * Keyboard: the field is not focused on open (the frame draws it at rest); one tap
 * focuses it. On iOS, Popup lifts the card above the keyboard.
 *
 * Voice (fixes handoff F5): the mic sits in the field (Field `speech`). The spoken words,
 * tidied, replace the text; Save stays off while it listens or tidies. Closing the popup
 * stops the mic and drops the words.
 */
export function EditSentencePopup({ visible, onClose }: EditSentencePopupProps) {
  const theme = useTheme();
  const m = useEditSentence({ onClose });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      dismissable={!m.saving}
      actions={
        <Button label={m.saveLabel} block loading={m.saving} disabled={!m.canSave && !m.saving} onPress={m.save} />
      }
    >
      <View style={{ marginTop: theme.space[4], marginBottom: ACTIONS_TOP }}>
        <Field
          variant="line"
          multiline
          rows={3}
          value={m.value}
          onChangeText={m.setValue}
          accessibilityLabel={m.fieldLabel}
          autoCapitalize="sentences"
          hint={m.hint}
          error={m.error ?? undefined}
          maxLength={m.maxLength}
          showCount
          speech={m.speech}
        />
      </View>
    </Popup>
  );
}
