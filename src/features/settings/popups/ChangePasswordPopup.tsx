import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Field, IconButton, icons, Popup, Text, type TextInputRef } from '@/components';
import { emailCopy } from '@/features/auth/model';
import { useTheme } from '@/theme';

import { useChangePassword } from '../accountHooks';
import { passwordCopy as copy } from '../model';

/**
 * Change password, from Settings, for an account that has one: the current password and a new one,
 * each under its name (two rows of dots look the same) and with its own line when it does not fit,
 * one eye that shows both, and "Save password". Return goes from the first field to the second,
 * then saves. Mounted only while open.
 */
export function ChangePasswordPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const m = useChangePassword({ onClose });
  const [shown, setShown] = useState(false);
  const next = useRef<TextInputRef>(null);
  const field = { variant: 'line', secureTextEntry: !shown, autoCapitalize: 'none', autoCorrect: false } as const;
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
      <View style={{ gap: space[3], marginBottom: space[5] }}>
        <Labelled label={copy.current}>
          <Field
            {...field}
            autoFocus
            value={m.current}
            onChangeText={m.setCurrent}
            accessibilityLabel={copy.current}
            error={m.currentError}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => next.current?.focus()}
            trailing={
              <IconButton
                icon={shown ? icons.hidePassword : icons.showPassword}
                variant="plain"
                accessibilityLabel={shown ? emailCopy.hidePassword : emailCopy.showPassword}
                onPress={() => setShown((v) => !v)}
              />
            }
          />
        </Labelled>
        <Labelled label={copy.next}>
          <Field
            {...field}
            ref={next}
            value={m.next}
            onChangeText={m.setNext}
            accessibilityLabel={copy.next}
            hint={copy.hint}
            error={m.nextError}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={m.save}
          />
        </Labelled>
      </View>
    </Popup>
  );
}

/** The name over its field. The field says it itself to a screen reader. */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[1.5] }}>
      <Text variant="captionStrong" color="onSurfaceVariant" aria-hidden>
        {label}
      </Text>
      {children}
    </View>
  );
}
