import { ConfirmPopup } from '@/components';

import type { ChatModel } from '../hooks';

export type DeleteChatPopupProps = {
  visible: boolean;
  deleteChat: ChatModel['deleteChat'];
  onClose: () => void;
};

/**
 * Delete chat confirm (fixes handoff F14; not drawn), in the pattern of the Block confirm
 * (40): "Delete this chat?", "Messages are removed for you only. Sam isn't told.", then
 * "Delete" (danger: it takes something away) and "Cancel".
 * Confirming hides every message so far from me only, plays the warning haptic and goes to
 * Inbox on Chats, where the chat is gone (useChat().deleteChat). While it is in flight the
 * button spins and the popup cannot be dismissed; a failure shows its line above the
 * buttons.
 */
export function DeleteChatPopup({ visible, deleteChat, onClose }: DeleteChatPopupProps) {
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={deleteChat.title}
      body={deleteChat.body}
      confirmLabel={deleteChat.confirmLabel}
      confirmVariant="danger"
      cancelLabel={deleteChat.cancelLabel}
      onConfirm={deleteChat.confirm}
      loading={deleteChat.pending}
      error={deleteChat.error}
    />
  );
}
