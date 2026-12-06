import { ConfirmPopup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';

export type DeleteChatPopupProps = {
  visible: boolean;
  deleteChat: ChatModel['deleteChat'];
  onClose: () => void;
};

/**
 * Delete chat confirm (fixes handoff F14; not drawn), in the pattern of the Block confirm
 * (40): "Delete this chat?", "Messages are removed for you only. Sam isn't told.", then
 * "Delete" (ink: it takes something away; the handoff's filled danger button) and "Cancel".
 * Confirming hides every message so far from me only, plays the warning haptic and goes to
 * Inbox on Chats, where the chat is gone (useChat().deleteChat). While it is in flight the
 * button spins and the popup cannot be dismissed; a failure shows its line between the body
 * and the buttons.
 */
export function DeleteChatPopup({ visible, deleteChat, onClose }: DeleteChatPopupProps) {
  const theme = useTheme();
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={deleteChat.title}
      body={deleteChat.body}
      confirmLabel={deleteChat.confirmLabel}
      confirmVariant="ink"
      cancelLabel={deleteChat.cancelLabel}
      onConfirm={deleteChat.confirm}
      loading={deleteChat.pending}
    >
      {deleteChat.error ? (
        <Text
          variant="caption"
          color="error"
          accessibilityRole="alert"
          style={{ marginTop: -theme.space[3], marginBottom: theme.space[4] }}
        >
          {deleteChat.error}
        </Text>
      ) : null}
    </ConfirmPopup>
  );
}
