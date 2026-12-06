import { View } from 'react-native';

import { Avatar } from './Avatar';

/**
 * Overlapping avatars for a group chat (.mf-avatars): a row of <Avatar size="sm"
 * halo="stack"/>, each after the first pulled left 10px (marginLeft -10), in the order
 * given (the other members, newest message first). Shows at most 3; never a "+2" count.
 * Decorative: the row or header next to it carries the names. `size` "xs" (30px, same
 * overlap) is the group chat header on a screen under 360px wide (fixes F14).
 *
 * Used by: 26-GroupChat, 31-InboxChats, 33-GroupChatAgrim, 41-ChatMenu, 42-ChatMenuAgrim,
 * 57-GroupChatDark.
 */
export type AvatarStackProps = {
  /** Avatar indexes (profiles.avatar), first drawn on the left. */
  faces: number[];
  /** @default 'sm' (32px). 'xs' (30px): ChatHeader under `layout.compactWidth`. */
  size?: 'sm' | 'xs';
};

/** Most faces shown; the rest are not drawn and never counted. */
const MAX_FACES = 3;

export function AvatarStack({ faces, size = 'sm' }: AvatarStackProps) {
  return (
    <View style={{ flexDirection: 'row', flexShrink: 0 }}>
      {faces.slice(0, MAX_FACES).map((face, index) => (
        <Avatar key={index} face={face} size={size} halo="stack" style={index > 0 ? { marginLeft: -10 } : undefined} />
      ))}
    </View>
  );
}
