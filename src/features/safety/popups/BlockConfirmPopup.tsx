import { ConfirmPopup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useBlock } from '../hooks';
import { useKeptPerson } from './useKeptPerson';

export type BlockConfirmPopupProps = {
  visible: boolean;
  /** Who is blocked. The popup keeps the last person while it closes. */
  person: { id: string; firstName: string } | null;
  onClose: () => void;
  /** Called after the popup closes, once the block went through. */
  onBlocked?: () => void;
};

/**
 * Block confirm (40-BlockConfirm). Opens from "Block Sam" in the profile menu (38).
 *
 * "Block Sam?", what blocking does and that Sam isn't told, then "Block" (ink: it takes
 * something away) and "Cancel". Confirming blocks, closes, then calls `onBlocked`
 * (useBlock). While the block is in flight the button spins and the popup cannot be
 * dismissed; a failure shows its line between the body and the buttons.
 */
export function BlockConfirmPopup({ visible, person, onClose, onBlocked }: BlockConfirmPopupProps) {
  const theme = useTheme();
  const shown = useKeptPerson(person);
  const m = useBlock(shown, { onClose, onBlocked });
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
