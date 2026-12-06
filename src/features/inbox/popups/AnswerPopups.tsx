import { usePopupSwitch } from '@/components';

import type { InboxPopup } from '../hooks';
import { IgnoreConfirmPopup } from './IgnoreConfirmPopup';
import { PassConfirmPopup } from './PassConfirmPopup';
import { RequestPopup } from './RequestPopup';
import { VouchConfirmPopup } from './VouchConfirmPopup';

/**
 * The popup that useInbox() says is open (Vouch, Pass, Ignore, or the request popup of one
 * of my own requests), one at a time (usePopupSwitch): after it closes it stays mounted, not
 * visible, for Popup's exit, and the next one mounts only then.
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
          candidateIds={shown.candidateIds}
          onClose={onClose}
        />
      );
    case 'pass':
      return <PassConfirmPopup key={popupKey(shown)} visible={visible} requestId={shown.requestId} onClose={onClose} />;
    case 'ignore':
      return <IgnoreConfirmPopup key={popupKey(shown)} visible={visible} requestId={shown.requestId} onClose={onClose} />;
    case 'request':
      return <RequestPopup key={popupKey(shown)} visible={visible} requestId={shown.requestId} onClose={onClose} />;
  }
}

/** One popup per answer: the same request and the same people picked is the same popup. */
function popupKey(p: InboxPopup): string {
  return p.kind === 'vouch' ? `vouch:${p.requestId}:${p.candidateIds.join(',')}` : `${p.kind}:${p.requestId}`;
}
