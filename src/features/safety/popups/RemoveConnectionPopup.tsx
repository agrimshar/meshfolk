import { View } from 'react-native';

import { Button, ChoiceRow, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useRemoveConnection } from '../hooks';
import { useKeptPerson } from './useKeptPerson';

export type RemoveConnectionPopupProps = {
  visible: boolean;
  /** Who is removed. The popup keeps the last person while it closes. */
  person: { id: string; firstName: string } | null;
  onClose: () => void;
  /** Called after the popup closes, once the removal went through: the caller's way out. */
  onRemoved?: () => void;
};

/**
 * Remove from network (fixes handoff F20; not drawn). Opens from "Remove from network" in
 * the profile menu (38) and the direct chat menu (F14). This popup is the confirm: nothing
 * else stacks on it.
 *
 * Serif title "Remove Sam?", then two radio rows 12px below it (ChoiceRow with `sub`, in a
 * radiogroup; the first is selected): "Only from my network" / "You stop seeing Sam. Sam
 * still sees you and can message you." and "For both of us" / "You leave each other's
 * networks. Sam isn't told, but you'll be gone from theirs. Scan in person to reconnect."
 * Then "Remove" (ink: it takes something away, as Block; a filled button) and "Cancel" (text).
 * Enter on the card does not press Remove (Popup presses only a primary button).
 *
 * Confirming removes, plays the warning haptic, closes, calls `onRemoved`, then shows the
 * toast "Removed Sam." (useRemoveConnection). While it is in flight Remove spins and the
 * popup cannot be dismissed; a failure shows its line above the buttons and the popup stays.
 */
export function RemoveConnectionPopup({ visible, person, onClose, onRemoved }: RemoveConnectionPopupProps) {
  const theme = useTheme();
  const shown = useKeptPerson(person);
  const m = useRemoveConnection(shown, { onClose, onRemoved });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      dismissable={!m.pending}
      actions={
        <>
          <Button label={m.confirmLabel} variant="ink" block loading={m.pending} onPress={m.confirm} />
          <Button label={m.cancelLabel} variant="text" block onPress={onClose} />
        </>
      }
    >
      <View accessibilityRole="radiogroup" style={{ marginTop: theme.space[3] }}>
        {m.modes.map((mode, i) => (
          <ChoiceRow
            key={mode.key}
            first={i === 0}
            label={mode.label}
            sub={mode.sub}
            selected={mode.selected}
            onPress={mode.select}
          />
        ))}
      </View>
      {m.error ? (
        <Text variant="caption" color="error" accessibilityRole="alert" style={{ marginTop: theme.space[2] }}>
          {m.error}
        </Text>
      ) : null}
      {/* Popup puts no space above its actions; 16px as in Report (.mf-popup__actions margin-top). */}
      <View style={{ height: theme.space[4] }} />
    </Popup>
  );
}
