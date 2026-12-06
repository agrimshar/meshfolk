import { ConfirmPopup } from '@/components';

import { useIgnoreConfirm } from '../hooks';

/**
 * Ignore: confirm (25-IgnoreConfirm). Opens from Ignore on the target's card. "Ignore" is
 * `ink` (.mf-btn--ink), "Keep it" the way out.
 */
export type IgnoreConfirmPopupProps = {
  visible: boolean;
  requestId: string;
  onClose: () => void;
};

export function IgnoreConfirmPopup({ visible, requestId, onClose }: IgnoreConfirmPopupProps) {
  const m = useIgnoreConfirm({ requestId, onClose });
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
