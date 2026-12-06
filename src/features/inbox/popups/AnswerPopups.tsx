import { usePopupSwitch } from '@/components';

import type { InboxPopup } from '../hooks';
import { IgnoreConfirmPopup } from './IgnoreConfirmPopup';
import { PassConfirmPopup } from './PassConfirmPopup';
import { VouchConfirmPopup } from './VouchConfirmPopup';

/**
 * The answer popup that useInbox() says is open (Vouch, Pass or Ignore), one at a time
 * (usePopupSwitch): after it closes it stays mounted, not visible, for Popup's exit, and the
 * next one mounts only then.
 */
export function AnswerPopups({ popup, onClose }: { popup: InboxPopup | null; onClose: () => void }) {
  const { mounted: shown, visible } = usePopupSwitch(popup, popupKey);
  if (!shown) return null;
  switch (shown.kind) {
    case 'vouch':
      return (
        <VouchConfirmPopup
          key={popupKey(shown)}
          visible={visible}
          requestId={shown.requestId}
          candidateId={shown.candidateId}
          onClose={onClose}
        />
      );
    case 'pass':
      return <PassConfirmPopup key={popupKey(shown)} visible={visible} requestId={shown.requestId} onClose={onClose} />;
    case 'ignore':
      return <IgnoreConfirmPopup key={popupKey(shown)} visible={visible} requestId={shown.requestId} onClose={onClose} />;
  }
}

/** One popup per answer: the same request and candidate is the same popup. */
function popupKey(p: InboxPopup): string {
  return p.kind === 'vouch' ? `vouch:${p.requestId}:${p.candidateId}` : `${p.kind}:${p.requestId}`;
}
