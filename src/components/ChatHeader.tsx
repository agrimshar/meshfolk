import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * The header of a chat (DirectChat.html, HelloChat.html, GroupChat.html). Render it as
 * the first child of <Screen top={56} padX={0}>.
 *
 * Layout: a row, 12px gap, centred vertically, padding 0 16px 12px.
 * 1. Glass IconButton icons.back, "Back", `onBack` (default router.back()).
 * 2. Direct chat (one face): <Avatar size="md" face={faces[0]} />, then a column:
 *    `title` as <Text variant="bodyStrong">, `subtitle` (if any) as
 *    <Text variant="caption" color="onSurfaceVariant"> ("Met in person, just now").
 *    With `onPressTitle` (fixes F14) the avatar and names are one pressable area (flex 1,
 *    12px gap) that opens their Connection profile; label "{title}" or "{title},
 *    {subtitle}". Without it, not pressable. With `onMore` (F14: the direct chat menu), a
 *    plain IconButton icons.more "More" at the right, as in a group chat; the frames draw
 *    none, so a direct chat I cannot act on passes no `onMore`.
 * 3. Group chat (two faces): one pressable area (.mf-chat-head, flex 1, 12px gap) holding
 *    <AvatarStack faces={faces} /> and the same title/subtitle column; `onPressTitle`
 *    opens "People in this chat" (F14). Accessibility: role button, label
 *    "{title}, {subtitle}". Then a plain IconButton icons.more "More" calling `onMore`.
 *    `group` picks this layout; it defaults to two faces or more. A group chat whose other
 *    members deleted their accounts but one passes `group` with one face (not drawn): the
 *    same pressable area and More, with that one face in the stack.
 *
 * Titles from the frames: "Sam" (direct), "Agrim and Sam" with "Intro by Sam, 3 people"
 * (group, seen by Priya), "Priya and Sam" (group, seen by Agrim).
 *
 * Narrow screen (window under `layout.compactWidth`, 360; fixes F14 at 320, the F10 rule):
 * gaps 8px (space-2) instead of 12, the direct chat face 44px (size "bloomSm"), the group
 * stack size "xs" (30px), and More pulled 8px left (its icon keeps 12px of its own box
 * beside the names). At 320 the names get 132px (direct) and 126px (group), so "Met in
 * person, just now" and "Intro by Sam, 3 people" show whole.
 *
 * The title takes a second line before it ends in an ellipsis, and a group's title a third, so a
 * long first name does not hide the other one ("Bartholomew-Alexander and Sam").
 *
 * Large text (from `layout.largeText`): the subtitle takes two lines too. When the window has room
 * for few words at that size (CROWDED), the faces go: the name says who it is, and it needs the room.
 * On a narrow screen no title takes the third line then: the messages need the room more.
 *
 * Web: the names are the page's heading (level 1).
 *
 * Used by: 13-DirectChat, 18-HelloChat, 26-GroupChat, 33-GroupChatAgrim, 41-ChatMenu,
 * 42-ChatMenuAgrim, 49-MessageFailed, 57-GroupChatDark.
 */
export type ChatHeaderProps = {
  title: string;
  subtitle?: string;
  /** The other members' avatar faces: one for a direct chat, two for a group chat. */
  faces: number[];
  /** The group chat layout (pressable title, More). Default: two faces or more. */
  group?: boolean;
  /** Direct chat: opens their profile. Group chat: opens "People in this chat" (F14). */
  onPressTitle?: () => void;
  /** Opens the chat menu popup. A direct chat shows More only when this is set. */
  onMore?: () => void;
  onBack?: () => void;
};

/** Window width over text size, under which the faces are left out: 390 from 150%, 320 from 125%. */
const CROWDED = 260;

/** Web: "Priya and Sam" is what this page is about. A phone's screen readers hear it on the button. */
const heading = Platform.OS === 'web' ? { role: 'heading' as const, 'aria-level': 1 } : null;

export function ChatHeader({ title, subtitle, faces, group, onPressTitle, onMore, onBack }: ChatHeaderProps): ReactNode {
  const theme = useTheme();
  const router = useRouter();
  const back = onBack ?? (() => router.back());
  const isGroup = group ?? faces.length > 1;
  const { width: windowWidth } = useWindowDimensions();
  const compact = windowWidth < theme.layout.compactWidth;
  const textScale = useFontScale();
  const showFaces = windowWidth / textScale >= CROWDED;
  const gap = compact ? theme.space[2] : theme.space[3];
  // Narrow screen: More's 48px box starts where the names end (its 24px icon is centred).
  const moreStyle = compact ? { marginLeft: -gap } : undefined;

  const names = (
    <View style={{ flexShrink: 1, minWidth: 0 }}>
      <Text variant="bodyStrong" numberOfLines={isGroup && (showFaces || !compact) ? 3 : 2}>
        {title}
      </Text>
      {subtitle ? (
        <Text variant="caption" color="onSurfaceVariant" numberOfLines={textScale >= theme.layout.largeText ? 2 : 1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );

  const label = subtitle ? `${title}, ${subtitle}` : title;
  const pressable = (lead: ReactNode) => (
    <View {...heading} style={{ flex: 1, minWidth: 0 }}>
      <Touchable
        onPress={onPressTitle}
        accessibilityLabel={label}
        style={{ minHeight: theme.layout.minTouch, flexDirection: 'row', alignItems: 'center', gap, borderRadius: theme.radius.sm }}
      >
        {lead}
        {names}
      </Touchable>
    </View>
  );
  const face = showFaces && faces.length > 0 ? <Avatar size={compact ? 'bloomSm' : 'md'} face={faces[0]} /> : null;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap,
        paddingHorizontal: theme.space[4],
        paddingBottom: theme.space[3],
      }}
    >
      <IconButton icon={icons.back} accessibilityLabel="Back" onPress={back} />
      {isGroup ? (
        <>
          {pressable(showFaces ? <AvatarStack faces={faces} size={compact ? 'xs' : 'sm'} /> : null)}
          <IconButton icon={icons.more} variant="plain" accessibilityLabel="More" onPress={onMore ?? noop} style={moreStyle} />
        </>
      ) : (
        <>
          {onPressTitle ? (
            pressable(face)
          ) : (
            <View {...(title ? heading : null)} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap }}>
              {face}
              {names}
            </View>
          )}
          {onMore ? (
            <IconButton icon={icons.more} variant="plain" accessibilityLabel="More" onPress={onMore} style={moreStyle} />
          ) : null}
        </>
      )}
    </View>
  );
}

const noop = () => {};
