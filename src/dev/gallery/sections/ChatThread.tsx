import { useState } from 'react';

import { Text } from '@/components';
import { ChatThread } from '@/features/chat/ChatThread';
import { threadItems, type LocalMessage } from '@/features/chat/thread';
import type { ChatMember, Message } from '@/lib/api.types';

import { defineSection } from '../types';
import { Frame } from '../ui';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const DAY = 24 * 60;

const member = (id: string, first_name: string, avatar: number, role: ChatMember['role']): ChatMember => ({
  id,
  first_name,
  avatar,
  role,
  joined_at: ago(9 * DAY),
  left_at: null,
  read_at: null,
  kind: 'met',
  introduced_by_name: null,
});
const members = [member('s', 'Sam', 1, 'introducer'), member('p', 'Priya', 2, 'target')];

const message = (id: number, sender_id: string | null, body: string, minutes: number, kind: Message['kind'] = 'text'): Message => ({
  id,
  conversation_id: 'c',
  sender_id,
  kind,
  body,
  created_at: ago(minutes),
  client_id: null,
});

const messages = [
  message(1, null, 'Sam introduced you. Everyone here can see this chat.', 9 * DAY, 'system'),
  message(2, 's', 'Priya, meet Agrim. Agrim is sharp and easy to work with. Worth twenty minutes.', 9 * DAY - 1, 'intro'),
  message(3, 'me', 'Thanks Sam. Priya, would you have twenty minutes this week?', DAY + 40),
  message(4, 'p', 'Happy to.', DAY + 20),
  message(5, 'p', 'Thursday morning works.', DAY + 19),
  message(6, 'p', 'Have a look at figma.com/file/deck before then, and at https://example.com/a-rather-long-address-that-has-to-wrap?page=2.', DAY + 18),
  message(7, 'me', 'Will do.', 12),
  message(8, 'me', 'See you Thursday.', 11),
];

const failed: LocalMessage = { clientId: 'f', body: 'I am bringing the deck.', sentAt: ago(1), status: 'failed' };

/** Every state at once: days, runs, links, a message that failed, somebody typing. */
function ChatThreadSection() {
  const [last, setLast] = useState('nothing');
  const [items] = useState(() => threadItems({ kind: 'intro', messages, local: [failed], myId: 'me', members }));
  return (
    <>
      <Frame height={700}>
        <ChatThread
          items={items}
          topLine={null}
          typing={{ name: 'Priya' }}
          retry={(key) => setLast(`retry ${key}`)}
          edit={(key) => setLast(`edit ${key}`)}
          discard={(key) => setLast(`discard ${key}`)}
          openPerson={(href) => setLast(`open ${href}`)}
          onReport={(id) => setLast(`report ${id}`)}
          loadOlder={() => {}}
          loadingOlder={false}
          bottomClearance={16}
          room={16}
        />
      </Frame>
      <Text variant="caption" color="onSurfaceVariant" testID="thread-readout">
        {`Last: ${last}.`}
      </Text>
    </>
  );
}

export default defineSection({ title: 'ChatThread', file: 'src/features/chat/ChatThread.tsx', status: 'built', order: 53, Component: ChatThreadSection });
