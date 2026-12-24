import { usePopupSwitch } from '@/components';

import type { InboxPopup } from '../hooks';
import { HelpPopup } from './HelpPopup';
import { NotNowPopup, PassPopup } from './NoPopups';
import { RequestPopup } from './RequestPopup';

const popupKey = (p: InboxPopup) => `${p.kind}:${p.requestId}`;

/**
 * The popup useInbox() says is open, one at a time (usePopupSwitch): I can help, Pass, Not now, or
 * one of my own asks.
 */
export function AnswerPopups({ popup, onClose }: { popup: InboxPopup | null; onClose: () => void }) {
  const { mounted: shown, visible } = usePopupSwitch(popup, popupKey);
  if (!shown) return null;
  const props = { visible, requestId: shown.requestId, onClose };
  switch (shown.kind) {
    case 'help':
      return <HelpPopup key={popupKey(shown)} {...props} />;
    case 'pass':
      return <PassPopup key={popupKey(shown)} {...props} />;
    case 'notNow':
      return <NotNowPopup key={popupKey(shown)} {...props} />;
    case 'request':
      return <RequestPopup key={popupKey(shown)} {...props} />;
  }
}
