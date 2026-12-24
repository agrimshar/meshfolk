import { ConfirmPopup } from '@/components';

import { useNotNowConfirm, usePassConfirm, type ConfirmModel } from '../useAnswers';

export type AnswerPopupProps = { visible: boolean; requestId: string; onClose: () => void };

/** Pass: nobody is told, and it cannot be taken back, so it is asked once. */
export function PassPopup(props: AnswerPopupProps) {
  return <NoPopup {...props} m={usePassConfirm(props)} />;
}

/** "Not now" to an introduction. */
export function NotNowPopup(props: AnswerPopupProps) {
  return <NoPopup {...props} m={useNotNowConfirm(props)} />;
}

function NoPopup({ visible, onClose, m }: AnswerPopupProps & { m: ConfirmModel }) {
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
