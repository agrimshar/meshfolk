import { ConfirmPopup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useDeleteAccount } from '../hooks';

export type DeleteAccountPopupProps = {
  visible: boolean;
  onClose: () => void;
};

/**
 * Delete account confirm (not drawn; the pattern of 40-BlockConfirm). Opens from "Delete
 * account" on Your profile.
 *
 * "Delete your account?", what goes and that it cannot be undone, then "Delete account"
 * (ink: it takes something away, the popup's one filled button) and "Cancel". Confirming
 * deletes the account on the server, closes, and signs out on this device: the gate shows
 * Sign in. While the call runs the button spins and the popup cannot be dismissed; a failure
 * (offline: "You're offline. Try again when you're back.") shows its line between the body
 * and the buttons, and the popup stays open. Mount it only while open (usePopupSwitch).
 */
export function DeleteAccountPopup({ visible, onClose }: DeleteAccountPopupProps) {
  const theme = useTheme();
  const m = useDeleteAccount({ onClose });
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={m.title}
      body={m.body}
      confirmLabel={m.confirmLabel}
      confirmVariant="ink"
      cancelLabel={m.cancelLabel}
      onConfirm={m.confirm}
      loading={m.pending}
    >
      {m.error ? (
        <Text
          variant="caption"
          color="error"
          accessibilityRole="alert"
          style={{ marginTop: -theme.space[3], marginBottom: theme.space[4] }}
        >
          {m.error}
        </Text>
      ) : null}
    </ConfirmPopup>
  );
}
