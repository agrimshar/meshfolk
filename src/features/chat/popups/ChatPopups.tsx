import { usePopupSwitch } from '@/components';
import { ReportPopup } from '@/features/safety/popups/ReportPopup';

import type { ChatModel } from '../hooks';
import { ChatMenuPopup } from './ChatMenuPopup';
import { LeaveChatPopup } from './LeaveChatPopup';

/**
 * The popups of one group chat: the menu (41, 42), Report (39, about the person the chat
 * is for) and the Leave confirm. useChat().popup says which one is open.
 *
 * usePopupSwitch mounts one popup at a time: when the menu hands over to Report or Leave,
 * the next one mounts after the menu's exit. Report is mounted only while open, so its
 * reason, note and tick start fresh each time.
 *
 * After "Send report" with "Also block" ticked, the chat stays open: no frame or rule says
 * where to go, and useChat() gives no onBlocked.
 */
export function ChatPopups({ m }: { m: ChatModel }) {
  const popup = usePopupSwitch(m.popup);
  return (
    <>
      {popup.mounted === 'menu' && m.menu ? (
        <ChatMenuPopup visible={popup.visible} menu={m.menu} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'report' ? (
        <ReportPopup visible={popup.visible} person={m.reportPerson} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'leave' ? (
        <LeaveChatPopup visible={popup.visible} leave={m.leave} onClose={m.closePopup} />
      ) : null}
    </>
  );
}
