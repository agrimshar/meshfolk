import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { Avatar } from './Avatar';
import { Text } from './Text';

/**
 * One chat message (.mf-bubble, .mf-bubble--me, .mf-bubble--intro, .mf-bubble--card,
 * .mf-bubble--failed, .mf-bubble__by). Text only, up to 2,000 characters, no reactions.
 *
 * Shape: maxWidth 80%, padding 12px 16px, `radius-md`, <Text variant="body">.
 * - theirs: alignSelf flex-start, `surface-container-high`, on-surface.
 * - mine:   alignSelf flex-end, `inverse-surface`, inverse-on-surface.
 * - intro:  alignSelf flex-start, `primary-container`, on-primary-container. The mutual's
 *   introduction that opens a group chat ("Priya, meet Agrim. ...").
 * - card:   alignSelf flex-start, `surface-container` with an inset 1px `outline` ring.
 *   Every message from another member of a group chat after the intro, always with
 *   `senderName`. Your own messages are always `mine`, in groups too.
 * - theirs is for direct chats only (no sender line).
 * Sender line (`senderName`, groups only): <Text variant="captionStrong"
 * color="onSurfaceVariant">, 2px below. With `senderFace` (intro only) a 16px
 * <Avatar size="by"/> sits before the name, 4px gap.
 * `failed`: the whole bubble at opacity 0.6; put <NotSentNotice/> right under it.
 * Accessibility: one text, "{senderName}: {text}" when there is a sender, else the text.
 *
 * Thread layout (not this component): an inverted FlatList, 8px between items, padding
 * 16, paddingBottom theme.layout.composerClearance (108). <SystemLine/> on top.
 *
 * Used by: 13-DirectChat, 26-GroupChat, 33-GroupChatAgrim, 41-ChatMenu, 42-ChatMenuAgrim,
 * 49-MessageFailed, 57-GroupChatDark.
 */
export type BubbleProps = {
  text: string;
  kind: 'mine' | 'theirs' | 'intro' | 'card';
  senderName?: string;
  senderFace?: number;
  failed?: boolean;
};

type Look = { bg: ColorToken; fg: ColorToken; align: 'flex-start' | 'flex-end'; ring?: boolean };

const looks: Record<BubbleProps['kind'], Look> = {
  theirs: { bg: 'surfaceContainerHigh', fg: 'onSurface', align: 'flex-start' },
  mine: { bg: 'inverseSurface', fg: 'inverseOnSurface', align: 'flex-end' },
  intro: { bg: 'primaryContainer', fg: 'onPrimaryContainer', align: 'flex-start' },
  card: { bg: 'surfaceContainer', fg: 'onSurface', align: 'flex-start', ring: true },
};

export function Bubble({ text, kind, senderName, senderFace, failed = false }: BubbleProps): ReactNode {
  const theme = useTheme();
  const look = looks[kind];

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={senderName ? `${senderName}: ${text}` : text}
      style={{
        alignSelf: look.align,
        maxWidth: '80%',
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors[look.bg],
        boxShadow: look.ring ? `inset 0 0 0 1px ${theme.colors.outline}` : undefined,
        opacity: failed ? 0.6 : 1,
      }}
    >
      {senderName ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1], marginBottom: 2 }}>
          {senderFace !== undefined ? <Avatar face={senderFace} size="by" /> : null}
          <Text variant="captionStrong" color="onSurfaceVariant">
            {senderName}
          </Text>
        </View>
      ) : null}
      <Text variant="body" color={look.fg}>
        {text}
      </Text>
    </View>
  );
}
