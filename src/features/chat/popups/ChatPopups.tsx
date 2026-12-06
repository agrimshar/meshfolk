import { usePopupSwitch } from '@/components';
import { BlockConfirmPopup } from '@/features/safety/popups/BlockConfirmPopup';
import { RemoveConnectionPopup } from '@/features/safety/popups/RemoveConnectionPopup';
import { ReportPopup } from '@/features/safety/popups/ReportPopup';

import { chatCopy } from '../model';
import type { ChatModel } from '../hooks';
import { ChatMenuPopup } from './ChatMenuPopup';
import { DeleteChatPopup } from './DeleteChatPopup';
import { DirectChatMenuPopup } from './DirectChatMenuPopup';
import { LeaveChatPopup } from './LeaveChatPopup';
import { PeopleInChatPopup } from './PeopleInChatPopup';

/**
 * The popups of one chat. useChat().popup says which one is open.
 * - Group chat: the menu (41, 42), "People in this chat" (F14), Report (39, about the person
 *   the chat is for) and the Leave confirm. After "Report sent" with "Also block", Done keeps
 *   the group chat open: blocking inside a three-person chat has no rules of its own yet
 *   (F14), and useChat() gives no onBlocked there.
 * - Direct chat (F14): the menu, Remove (F20), Report, the Block confirm and the Delete chat
 *   confirm. A block (also Done after "Also block"), a removal and a delete close the chat
 *   and show Inbox on Chats.
 *
 * usePopupSwitch mounts one popup at a time: when a menu hands over to the next popup, the
 * next one mounts after the menu's exit. Report and Remove are mounted only while open, so
 * their choices start fresh each time.
 */
export function ChatPopups({ m }: { m: ChatModel }) {
  const popup = usePopupSwitch(m.popup);
  return (
    <>
      {popup.mounted === 'menu' && m.menu ? (
        <ChatMenuPopup visible={popup.visible} menu={m.menu} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'menu' && m.directMenu ? (
        <DirectChatMenuPopup visible={popup.visible} menu={m.directMenu} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'people' ? (
        <PeopleInChatPopup
          visible={popup.visible}
          title={chatCopy.people.title}
          people={m.people}
          onOpen={m.openPerson}
          onClose={m.closePopup}
        />
      ) : null}
      {popup.mounted === 'report' ? (
        <ReportPopup visible={popup.visible} person={m.reportPerson} onClose={m.closePopup} onBlocked={m.onBlocked} />
      ) : null}
      {popup.mounted === 'remove' ? (
        <RemoveConnectionPopup
          visible={popup.visible}
          person={m.reportPerson}
          onClose={m.closePopup}
          onRemoved={m.onRemoved}
        />
      ) : null}
      {popup.mounted === 'block' ? (
        <BlockConfirmPopup visible={popup.visible} person={m.reportPerson} onClose={m.closePopup} onBlocked={m.onBlocked} />
      ) : null}
      {popup.mounted === 'delete' ? (
        <DeleteChatPopup visible={popup.visible} deleteChat={m.deleteChat} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'leave' ? (
        <LeaveChatPopup visible={popup.visible} leave={m.leave} onClose={m.closePopup} />
      ) : null}
    </>
  );
}
