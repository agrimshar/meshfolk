import { ConfirmPopup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';

/**
 * Leave chat: confirm (not drawn; the handoff asks for a confirm because leaving cannot be
 * undone). Opens from "Leave chat" in the group chat menu. The confirm takes something
 * away, so it is `ink`. While the leave is in flight the button spins and the popup cannot
 * be dismissed. On success the hook closes it and goes back; a failure shows its line
 * between the body and the buttons.
 */
export type LeaveChatPopupProps = {
  visible: boolean;
  leave: ChatModel['leave'];
  onClose: () => void;
};

export function LeaveChatPopup({ visible, leave, onClose }: LeaveChatPopupProps) {
  const theme = useTheme();
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={leave.title}
      body={leave.body}
      confirmLabel={leave.confirmLabel}
      confirmVariant="ink"
      cancelLabel={leave.cancelLabel}
      onConfirm={leave.confirm}
      loading={leave.pending}
    >
      {leave.error ? (
        <Text
          variant="caption"
          color="error"
          accessibilityRole="alert"
          style={{ marginTop: -theme.space[3], marginBottom: theme.space[4] }}
        >
          {leave.error}
        </Text>
      ) : null}
    </ConfirmPopup>
  );
}
