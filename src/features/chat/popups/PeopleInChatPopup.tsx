import { View } from 'react-native';

import { Avatar, PersonRow, Popup } from '@/components';
import { useTheme } from '@/theme';

import type { ChatModel } from '../hooks';

/**
 * People in this chat (fixes handoff F14; not drawn). Opens from the group chat's header and menu.
 *
 * Serif title "People in this chat", then one PersonRow per other member still in the chat,
 * 12px below the title, in the header's order (the introduced person first, the introducer
 * last): <Avatar> (weakTie when introduced, as in All people), the first name, and "Met in
 * person", "Introduced by Sam", "Not connected" or "Blocked". Label "Priya. Introduced by
 * Sam". A row opens that person's profile, or, when there is none to open, what I can do about
 * them (PersonInChatPopup). Close (top right), a scrim tap, Escape and Android back close it.
 */
export type PeopleInChatPopupProps = {
  visible: boolean;
  title: string;
  people: ChatModel['people'];
  onOpen: ChatModel['pressPerson'];
  onClose: () => void;
};

export function PeopleInChatPopup({ visible, title, people, onOpen, onClose }: PeopleInChatPopupProps) {
  const theme = useTheme();
  return (
    <Popup visible={visible} onClose={onClose} title={title}>
      <View style={{ marginTop: theme.space[3], marginBottom: theme.space[2] }}>
        {people.map((p, i) => (
          <PersonRow
            key={p.id}
            first={i === 0}
            leading={<Avatar face={p.face} weakTie={p.weakTie} />}
            title={p.firstName}
            subtitle={p.subtitle}
            accessibilityLabel={p.accessibilityLabel}
            onPress={() => onOpen(p)}
          />
        ))}
      </View>
    </Popup>
  );
}
