import { View } from 'react-native';

import { Button, Field, Popup } from '@/components';
import { useTheme } from '@/theme';

import { useChangeName } from '../accountHooks';
import { nameCopy as copy, settingsCopy } from '../model';

/**
 * Change first name, from Settings: who sees it and how often it can change, one field that holds
 * the name of now, and "Save name", which Return presses too. The same name again only closes.
 * Mounted only while open.
 */
export function ChangeNamePopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const m = useChangeName({ onClose });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={copy.title}
      body={copy.body}
      dismissable={!m.saving}
      error={m.error}
      actions={<Button label={copy.save} block loading={m.saving} onPress={m.save} />}
    >
      <View style={{ marginBottom: space[5] }}>
        <Field
          variant="line"
          autoFocus
          value={m.value}
          onChangeText={m.setValue}
          accessibilityLabel={settingsCopy.firstName}
          hint={m.hint}
          error={m.fieldError}
          maxLength={m.maxLength}
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="done"
          onSubmitEditing={m.save}
        />
      </View>
    </Popup>
  );
}
