import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type KeyDownEvent, type ViewStyle } from 'react-native';

import { splitLinks } from '@/lib/textLinks';
import { useTheme, type ColorToken } from '@/theme';

import { Avatar } from './Avatar';
import { useQuietFill } from './ground';
import { ignoreReleaseClick, isTouchFirst } from './longPress';
import { Text } from './Text';
import { Touchable } from './Touchable';

/** Where a bubble sits in a run of one person's messages. */
export type BubblePosition = 'single' | 'first' | 'middle' | 'last';

/** What a screen reader offers on a bubble besides reading it. */
export type BubbleAction = { label: string; run: () => void };

/**
 * One chat message (.mf-bubble and its modifiers). Words only, up to 2,000 characters.
 *
 * Shape: maxWidth 80% of the row, 12px 16px padding, `radius-md`, <Text variant="body">.
 * - mine:   on the right, `inverse-surface`, inverse-on-surface.
 * - theirs: direct chats, on the left, the quiet fill (`fillOnGround` on the paper).
 * - intro:  group chats, `primary-container`: the note that opens the chat, with `senderFace`.
 * - card:   group chats, `surface-container` with a hairline `outline` ring: everyone else.
 * `position`: in a run, the corners on the writer's side that meet another bubble are 4px, and
 * only the first bubble has a sender line (the caller leaves `senderName` out of the others).
 * `failed`: not a filled bubble any more but an outlined one, `surface-container` with
 * `on-surface` words at full contrast and a 2px `danger` line. <NotSentNotice/> goes under it.
 *
 * Sender line: `senderName` in captionStrong, 2px above the words, the 16px face before it. On an
 * opening line of an introduction it also says for whom: "Sam to Priya", and on mine "To Priya".
 * With `onPressSender` it is a button (`senderLabel`, "View Sam's profile"). On the web it is no
 * Tab stop, because a long thread would have dozens; the message menu has the same item.
 *
 * Links (src/lib/textLinks.ts) are underlined and call `onPressLink` with the full address.
 * They are never an <a href>: a browser would open, or preview, the page before the person has
 * seen where it goes.
 *
 * Press: `onPress` (the thread shows the time). Long press: `onOpenMenu`. On a phone's browser
 * the words cannot be selected, since the long press is taken; the menu has Copy.
 *
 * Screen readers hear `author`, then the words: "Sam: Happy to." or "You, not sent: Here it is.",
 * then `time`. On a phone the words are one element: a double tap opens the menu, and `actions`
 * are in the rotor or the actions menu. On the web `author` is text that only they read.
 *
 * Used by: 13-DirectChat, 26-GroupChat, 33-GroupChatAgrim, 41-ChatMenu, 42-ChatMenuAgrim,
 * 49-MessageFailed, 57-GroupChatDark.
 */
export type BubbleProps = {
  text: string;
  kind: 'mine' | 'theirs' | 'intro' | 'card';
  /** Who wrote it, for whom on an opening line, and its state when it is not simply sent: "You", "Sam to you", "You, not sent". */
  author: string;
  /** "12:41". Said after the words, not drawn. */
  time?: string;
  /** @default 'single' */
  position?: BubblePosition;
  failed?: boolean;
  /** Drawn above the words. Groups only: who wrote it, on one of mine whom it was for. */
  senderName?: string;
  senderFace?: number;
  onPressSender?: () => void;
  senderLabel?: string;
  onPress?: () => void;
  onOpenMenu?: () => void;
  onPressLink?: (url: string) => void;
  /** iOS and Android. The web has a button beside the bubble instead. */
  actions?: readonly BubbleAction[];
};

type Look = { bg: ColorToken; fg: ColorToken };

const looks: Record<Exclude<BubbleProps['kind'], 'theirs'> | 'failed', Look> = {
  mine: { bg: 'inverseSurface', fg: 'inverseOnSurface' },
  intro: { bg: 'primaryContainer', fg: 'onPrimaryContainer' },
  card: { bg: 'surfaceContainer', fg: 'onSurface' },
  failed: { bg: 'surfaceContainer', fg: 'onSurface' },
};

const web = Platform.OS === 'web';

export function Bubble({
  text,
  kind,
  author,
  time,
  position = 'single',
  failed = false,
  senderName,
  senderFace,
  onPressSender,
  senderLabel,
  onPress,
  onOpenMenu,
  onPressLink,
  actions = [],
}: BubbleProps): ReactNode {
  const theme = useTheme();
  const quietFill = useQuietFill();
  const look: Look = failed ? looks.failed : kind === 'theirs' ? { bg: quietFill, fg: 'onSurface' } : looks[kind];
  const ring = failed
    ? `inset 0 0 0 ${theme.stroke.selected}px ${theme.colors.danger}`
    : kind === 'card'
      ? `inset 0 0 0 ${theme.stroke.hairline}px ${theme.colors.outline}`
      : undefined;

  const press = () => {
    // Web: the click that ends a text selection is not a press.
    if (web && String(window.getSelection() ?? '') !== '') return;
    onPress?.();
  };

  const longPress = onOpenMenu
    ? () => {
        ignoreReleaseClick();
        onOpenMenu();
      }
    : undefined;

  const sender = senderName ? (
    <>
      {senderFace !== undefined ? <Avatar face={senderFace} size="by" /> : null}
      <Text variant="captionStrong" color={failed ? 'onSurface' : kind === 'mine' ? look.fg : 'onSurfaceVariant'} style={styles.shrink}>
        {senderName}
      </Text>
    </>
  ) : null;
  const senderRow: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: theme.space[1], paddingBottom: 2 };
  // 48px without a bigger look: up through the bubble's padding and the 12px gap over a run,
  // down into the 4px of air above the first line of words.
  const senderTarget: ViewStyle = { alignSelf: 'flex-start', zIndex: 1, marginTop: -theme.space[5], paddingTop: theme.space[5] };

  const words = (
    <Text variant="body" color={look.fg} style={isTouchFirst() ? styles.unselectable : undefined}>
      {onPressLink
        ? splitLinks(text).map(({ text: part, url }, i) =>
            url ? (
              <Text
                key={i}
                variant="body"
                color={look.fg}
                accessibilityRole="link"
                onPress={() => onPressLink(url)}
                onLongPress={longPress}
                style={styles.link}
                {...(web ? { tabIndex: 0, onKeyDown: pressOnEnter } : null)}
              >
                {part}
              </Text>
            ) : (
              part
            ),
          )
        : text}
    </Text>
  );

  return (
    <Pressable
      accessible={false}
      tabIndex={web ? -1 : undefined}
      onPress={onPress ? press : undefined}
      onLongPress={longPress}
      style={[
        styles.shrink,
        styles.bubble,
        corners(theme.radius.md, theme.space[1], position, kind === 'mine'),
        {
          alignSelf: kind === 'mine' ? 'flex-end' : 'flex-start',
          paddingVertical: theme.space[3],
          paddingHorizontal: theme.space[4],
          backgroundColor: theme.colors[look.bg],
          boxShadow: ring,
        },
      ]}
    >
      {!sender ? null : onPressSender ? (
        <Touchable
          onPress={onPressSender}
          feedback="quiet"
          accessibilityLabel={senderLabel ?? senderName}
          tabIndex={web ? -1 : undefined}
          style={[senderRow, senderTarget]}
        >
          {sender}
        </Touchable>
      ) : (
        <View aria-hidden importantForAccessibility="no-hide-descendants" style={senderRow}>
          {sender}
        </View>
      )}
      {web ? (
        <View>
          <View style={styles.spokenOnly}>
            <Text>{`${author}: `}</Text>
          </View>
          {words}
        </View>
      ) : (
        <View
          accessible
          accessibilityLabel={`${author}: ${text}`}
          accessibilityValue={time ? { text: time } : undefined}
          accessibilityActions={[
            ...(onOpenMenu ? [{ name: 'activate', label: 'show options' }] : []),
            ...actions.map(({ label }) => ({ name: label, label })),
          ]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'activate') onOpenMenu?.();
            else actions.find(({ label }) => label === actionName)?.run();
          }}
        >
          {words}
        </View>
      )}
    </Pressable>
  );
}

/** A run reads as one shape: the corners between its bubbles are tight on the writer's side. */
function corners(round: number, tight: number, position: BubblePosition, mine: boolean): ViewStyle {
  const top = position === 'middle' || position === 'last' ? tight : round;
  const bottom = position === 'middle' || position === 'first' ? tight : round;
  return mine
    ? { borderRadius: round, borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderRadius: round, borderTopLeftRadius: top, borderBottomLeftRadius: bottom };
}

/** Web: a link that is no <a> takes Enter only when told to. */
function pressOnEnter(e: KeyDownEvent) {
  if ((e.nativeEvent as unknown as KeyboardEvent).key !== 'Enter') return;
  e.preventDefault();
  (e.currentTarget as unknown as HTMLElement).click();
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '80%' },
  shrink: { flexShrink: 1, minWidth: 0 },
  unselectable: { userSelect: 'none' },
  link: { textDecorationLine: 'underline' },
  spokenOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
