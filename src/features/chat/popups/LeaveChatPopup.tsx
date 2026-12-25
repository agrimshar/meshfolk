import { ConfirmPopup } from '@/components';

import type { ChatModel } from '../hooks';

/**
 * Leave chat: confirm (not drawn; the handoff asks for a confirm because leaving cannot be
 * undone). Opens from "Leave chat" in the group chat menu. The confirm takes something
 * away, so it is `danger`. While the leave is in flight the button spins and the popup cannot
 * be dismissed. On success the hook closes it and goes back; a failure shows its line
 * above the buttons.
 */
export type LeaveChatPopupProps = {
  visible: boolean;
  leave: ChatModel['leave'];
  onClose: () => void;
};

export function LeaveChatPopup({ visible, leave, onClose }: LeaveChatPopupProps) {
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={leave.title}
      body={leave.body}
      confirmLabel={leave.confirmLabel}
      confirmVariant="danger"
      cancelLabel={leave.cancelLabel}
      onConfirm={leave.confirm}
      loading={leave.pending}
      error={leave.error}
    />
  );
}
