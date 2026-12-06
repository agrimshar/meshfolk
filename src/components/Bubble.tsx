import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { Avatar } from './Avatar';
import { focusRing } from './Button';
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
 * `onPressSender` (fixes F14, group chats): the sender line (face and name) is a button that
 *   opens their profile, label `senderLabel` ("View Sam's profile"), its touch area grown to
 *   the bubble's top and side edges (hitSlop 12 / 16). Pressed: opacity 0.7.
 * Accessibility: one text, "{senderName}: {text}" when there is a sender, else the text.
 *   With `onPressSender` the bubble is not one element (a button inside it must be
 *   reachable): the sender button, then the text with the label "{senderName}: {text}".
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
  /** Group chats: the sender line opens their profile (F14). */
  onPressSender?: () => void;
  /** With onPressSender: "View Sam's profile". */
  senderLabel?: string;
};

type Look = { bg: ColorToken; fg: ColorToken; align: 'flex-start' | 'flex-end'; ring?: boolean };

const looks: Record<BubbleProps['kind'], Look> = {
  theirs: { bg: 'surfaceContainerHigh', fg: 'onSurface', align: 'flex-start' },
  mine: { bg: 'inverseSurface', fg: 'inverseOnSurface', align: 'flex-end' },
  intro: { bg: 'primaryContainer', fg: 'onPrimaryContainer', align: 'flex-start' },
  card: { bg: 'surfaceContainer', fg: 'onSurface', align: 'flex-start', ring: true },
};

/** The sender line's touch area reaches the bubble's padding (12 top, 16 each side). */
const SENDER_SLOP = { top: 12, bottom: 4, left: 16, right: 16 };

export function Bubble({
  text,
  kind,
  senderName,
  senderFace,
  failed = false,
  onPressSender,
  senderLabel,
}: BubbleProps): ReactNode {
  const theme = useTheme();
  const look = looks[kind];
  const label = senderName ? `${senderName}: ${text}` : text;
  const linked = Boolean(senderName && onPressSender);

  const sender = senderName ? (
    <>
      {senderFace !== undefined ? <Avatar face={senderFace} size="by" /> : null}
      <Text variant="captionStrong" color="onSurfaceVariant">
        {senderName}
      </Text>
    </>
  ) : null;
  const senderRow = { flexDirection: 'row', alignItems: 'center', gap: theme.space[1], marginBottom: 2 } as const;

  return (
    <View
      accessible={!linked}
      accessibilityRole={linked ? undefined : 'text'}
      accessibilityLabel={linked ? undefined : label}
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
      {linked ? (
        <Pressable
          onPress={onPressSender}
          accessibilityRole="button"
          accessibilityLabel={senderLabel ?? senderName}
          hitSlop={SENDER_SLOP}
          style={(state) => [
            senderRow,
            { alignSelf: 'flex-start' },
            focusRing(theme, (state as { focused?: boolean }).focused),
            { opacity: state.pressed ? 0.7 : 1 },
          ]}
        >
          {sender}
        </Pressable>
      ) : sender ? (
        <View style={senderRow}>{sender}</View>
      ) : null}
      <Text variant="body" color={look.fg} accessibilityLabel={linked ? label : undefined}>
        {text}
      </Text>
    </View>
  );
}
