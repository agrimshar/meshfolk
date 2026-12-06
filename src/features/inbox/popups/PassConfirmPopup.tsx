import { ConfirmPopup } from '@/components';

import { usePassConfirm } from '../hooks';

/**
 * Pass: confirm (not drawn; built like 25-IgnoreConfirm). Opens from Pass on the mutual's
 * card. The confirm takes something away, so it is `ink`.
 */
export type PassConfirmPopupProps = {
  visible: boolean;
  requestId: string;
  onClose: () => void;
};

export function PassConfirmPopup({ visible, requestId, onClose }: PassConfirmPopupProps) {
  const m = usePassConfirm({ requestId, onClose });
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
    />
  );
}
