import { ConfirmPopup } from '@/components';

import { useBlock } from '../hooks';
import { useKeptPerson } from './useKeptPerson';

export type BlockConfirmPopupProps = {
  visible: boolean;
  /** Who is blocked. The popup keeps the last person while it closes. */
  person: { id: string; firstName: string } | null;
  /** What blocking does here, when it is not the usual: in a chat with others, the chat goes on. */
  body?: string;
  onClose: () => void;
  /** Called after the popup closes, once the block went through. */
  onBlocked?: () => void;
};

/**
 * Block confirm (40-BlockConfirm). Opens from "Block Sam" in the profile menu (38).
 *
 * "Block Sam?", what blocking does and that Sam isn't told, then "Block" (danger: it takes
 * something away) and "Cancel". Confirming blocks, closes, then calls `onBlocked`
 * (useBlock). While the block is in flight the button spins and the popup cannot be
 * dismissed; a failure shows its line above the buttons.
 */
export function BlockConfirmPopup({ visible, person, body, onClose, onBlocked }: BlockConfirmPopupProps) {
  const shown = useKeptPerson(person);
  const m = useBlock(shown, { onClose, onBlocked });
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={m.title}
      body={body ?? m.body}
      confirmLabel={m.confirmLabel}
      confirmVariant="danger"
      cancelLabel={m.cancelLabel}
      onConfirm={m.confirm}
      loading={m.pending}
      error={m.error}
    />
  );
}
