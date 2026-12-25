import { View } from 'react-native';

import { AvatarGrid, Button, Popup, SectionLabel, Text, WearGrid } from '@/components';
import { useTheme } from '@/theme';

import { useAvatarPicker } from '../me/hooks';

export type AvatarPickerPopupProps = {
  visible: boolean;
  onClose: () => void;
};

/** AvatarPicker.html: 6px between the title and the body, 20px under it. No tokens for these. */
const BODY_TOP = 6;
const BODY_BOTTOM = 20;

/**
 * Pick your monster (43-AvatarPicker). Opens from "Change avatar" on Your profile.
 *
 * The 8 faces in two rows and, under them, the things a monster can wear, which show on all eight
 * at once; tapping only selects. "Save" (the one filled button) writes both, the new picture
 * shows on Your profile at once, and the popup closes. Mount it only while it is open
 * (usePopupSwitch), so a pick that was not saved is forgotten.
 * While a save is in flight a tap on the scrim or Android back does not close it; a
 * failure shows its line under the grid and the popup stays.
 */
export function AvatarPickerPopup({ visible, onClose }: AvatarPickerPopupProps) {
  const theme = useTheme();
  const m = useAvatarPicker({ onClose });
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
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: BODY_TOP, marginBottom: BODY_BOTTOM }}>
        {m.body}
      </Text>
      <AvatarGrid value={m.value} onChange={m.select} accessibilityLabel={m.monstersLabel} />
      <View style={{ height: theme.space[6] }} />
      <SectionLabel text={m.wearLabel} spacing="popup" />
      <WearGrid value={m.value} onChange={m.select} accessibilityLabel={m.wearLabel} />
      {m.error ? (
        <Text variant="caption" color="error" accessibilityRole="alert" style={{ marginTop: theme.space[4] }}>
          {m.error}
        </Text>
      ) : null}
      {/* Popup puts no space above its actions; the frame has 24px (.mf-popup__actions margin-top). */}
      <View style={{ height: theme.space[6] }} />
    </Popup>
  );
}
