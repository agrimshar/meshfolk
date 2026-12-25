import { View } from 'react-native';

import { Button, ChipRow, Field, Popup, SectionLabel, TagChip } from '@/components';
import type { AddTagModel } from '@/features/profile/me/hooks';
import { useTheme } from '@/theme';

export type AddTagPopupProps = {
  visible: boolean;
  /** From useProfileAddTag (Your profile) or useOnboardingAddTag (onboarding step 3). */
  m: AddTagModel;
  onClose: () => void;
};

/**
 * Add a tag (44-AddTag). Used over Your profile and over onboarding step 3.
 *
 * A one-line field, the sentence suggestions as chips (one tap adds the tag and closes;
 * hidden with their label when there are none), and "Add tag". Presentational: it calls
 * no data hook. Render it through usePopupSwitch from a component of its own that calls
 * the hook, so the typed text is forgotten each time the popup closes.
 */
export function AddTagPopup({ visible, m, onClose }: AddTagPopupProps) {
  const theme = useTheme();

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      dismissable={!m.saving}
      actions={<Button label={m.submitLabel} block disabled={!m.canSubmit} loading={m.saving} onPress={m.submit} />}
    >
      <View style={{ marginTop: theme.space[4], marginBottom: theme.space[4] }}>
        <Field
          variant="line"
          value={m.value}
          onChangeText={m.setValue}
          accessibilityLabel={m.fieldLabel}
          autoFocus
          autoCapitalize="sentences"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={m.submit}
          error={m.error ?? undefined}
        />
      </View>
      {m.suggestions.length > 0 ? (
        <>
          <SectionLabel text={m.suggestionsLabel} spacing="popup" />
          <ChipRow>
            {m.suggestions.map((s) => (
              <TagChip key={s.tag} tag={s.tag} onPress={s.add} />
            ))}
          </ChipRow>
        </>
      ) : null}
      {/* Popup puts no space above its actions; the frame has 24px (.mf-popup__actions margin-top). */}
      <View style={{ height: theme.space[6] }} />
    </Popup>
  );
}
