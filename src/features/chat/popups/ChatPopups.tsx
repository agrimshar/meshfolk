import { usePopupSwitch } from '@/components';
import { ThankPopup } from '@/features/introduce/popups/ThankPopup';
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
import { PersonInChatPopup } from './PersonInChatPopup';

/**
 * The popups of one chat. useChat().popup says which one is open, `subject` whom it is about.
 * - Group chat: the menu (41, 42), "People in this chat" (F14), one person of it, Report (39), the
 *   Block confirm and the Leave confirm. After a block the chat stays, without their messages.
 * - Direct chat (F14): the menu, Remove (F20), Report, the Block confirm and the Delete chat
 *   confirm. A block (also Done after "Block Sam as well"), a removal and a delete close the chat
 *   and show Inbox on Chats.
 * - Both: Report for one message, from its own menu (ChatThread).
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
          onOpen={m.pressPerson}
          onClose={m.closePopup}
        />
      ) : null}
      {popup.mounted === 'person' && m.personMenu ? (
        <PersonInChatPopup visible={popup.visible} menu={m.personMenu} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'report' ? (
        <ReportPopup
          visible={popup.visible}
          person={m.subject}
          message={m.reported}
          onClose={m.closePopup}
          onBlocked={m.onBlocked}
        />
      ) : null}
      {popup.mounted === 'remove' ? (
        <RemoveConnectionPopup
          visible={popup.visible}
          person={m.subject}
          onClose={m.closePopup}
          onRemoved={m.onRemoved}
        />
      ) : null}
      {popup.mounted === 'block' ? (
        <BlockConfirmPopup
          visible={popup.visible}
          person={m.subject}
          body={m.blockBody}
          onClose={m.closePopup}
          onBlocked={m.onBlocked}
        />
      ) : null}
      {popup.mounted === 'delete' ? (
        <DeleteChatPopup visible={popup.visible} deleteChat={m.deleteChat} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'thank' && m.thanks ? <ThankPopup visible={popup.visible} thanks={m.thanks} onClose={m.closePopup} /> : null}
      {popup.mounted === 'leave' ? (
        <LeaveChatPopup visible={popup.visible} leave={m.leave} onClose={m.closePopup} />
      ) : null}
    </>
  );
}
