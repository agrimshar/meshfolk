import { usePopupSwitch } from '@/components';
import { BlockConfirmPopup } from '@/features/safety/popups/BlockConfirmPopup';
import { ReportPopup } from '@/features/safety/popups/ReportPopup';

import type { InboxPopup } from '../hooks';
import { CardMenu } from './CardMenu';
import { HelpPopup } from './HelpPopup';
import { NotNowPopup, PassPopup } from './NoPopups';
import { RequestPopup } from './RequestPopup';

const popupKey = (p: InboxPopup) => `${p.kind}:${p.requestId}`;

/**
 * The popup useInbox() says is open, one at a time (usePopupSwitch): I can help, Pass, Not now, the
 * menu of a card with its Report and Block, or one of my own asks.
 */
export function AnswerPopups({ popup, onOpen, onClose }: { popup: InboxPopup | null; onOpen: (popup: InboxPopup) => void; onClose: () => void }) {
  const { mounted: shown, visible } = usePopupSwitch(popup, popupKey);
  if (!shown) return null;
  const { requestId } = shown;
  const props = { visible, requestId, onClose };
  switch (shown.kind) {
    case 'help':
      return <HelpPopup key={popupKey(shown)} {...props} />;
    case 'pass':
      return <PassPopup key={popupKey(shown)} {...props} />;
    case 'notNow':
      return <NotNowPopup key={popupKey(shown)} {...props} />;
    case 'request':
      return <RequestPopup key={popupKey(shown)} {...props} />;
    case 'menu':
      return <CardMenu visible={visible} people={shown.people} onPick={(kind, person) => onOpen({ kind, requestId, person })} onClose={onClose} />;
    case 'report':
      return <ReportPopup key={popupKey(shown)} visible={visible} person={shown.person} onClose={onClose} />;
    case 'block':
      return <BlockConfirmPopup key={popupKey(shown)} visible={visible} person={shown.person} body={shown.person.block?.body} onClose={onClose} />;
  }
}
