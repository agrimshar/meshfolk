import { useState } from 'react';
import { View } from 'react-native';

import { Button, Field, Popup } from '@/components';
import { KEPT_ASK_MAX } from '@/lib/contract/nextStep';
import { useTheme } from '@/theme';

import { useKeep } from '../hooks';
import { canKeep, keptCopy } from '../keptModel';

/**
 * "What are you looking for?": an ask for myself, kept until somebody I know may be able to help.
 * From the empty Network and from "Asks you keep". The words stay in the field when it fails.
 */
export function WriteDownPopup({
  visible,
  onClose,
  onKept,
}: {
  visible: boolean;
  onClose: () => void;
  /** After it closed: say so, where the screen behind does not show it. */
  onKept?: () => void;
}) {
  const { space } = useTheme();
  const [words, setWords] = useState('');
  const { keep, pending, error, clearError } = useKeep();
  const { write } = keptCopy;
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={write.title}
      body={write.body}
      error={error}
      dismissable={!pending}
      actions={
        <Button
          label={write.save}
          block
          loading={pending}
          disabled={!canKeep(words)}
          onPress={() =>
            keep(
              { message: words },
              {
                onKept: () => {
                  onClose();
                  setWords('');
                  onKept?.();
                },
              },
            )
          }
        />
      }
    >
      <View style={{ marginBottom: space[6] }}>
        <Field
          variant="line"
          multiline
          rows={2}
          value={words}
          onChangeText={(text) => {
            clearError();
            setWords(text);
          }}
          accessibilityLabel={write.field}
          placeholder={write.placeholder}
          maxLength={KEPT_ASK_MAX}
          autoCapitalize="sentences"
        />
      </View>
    </Popup>
  );
}
