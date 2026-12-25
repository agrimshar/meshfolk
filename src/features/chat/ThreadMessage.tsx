import { memo, useState } from 'react';
import { Platform, StyleSheet, View, type PointerEvent, type ViewStyle } from 'react-native';

import { Bubble, DateDivider, Icon, icons, NotSentNotice, ReadReceipt, SystemLine, Touchable, type BubbleAction } from '@/components';
import { clockLabel } from '@/lib/clock';
import { useTheme } from '@/theme';

import { chatCopy } from './model';
import { messageMenuLabel, spokenAuthor, type BubbleItemVM, type ThreadRowVM } from './thread';

/** What a row can ask the thread to do. The same object for every row and every render. */
export type ThreadActions = {
  toggleTime: (key: string) => void;
  openMenu: (item: BubbleItemVM) => void;
  openLink: (url: string) => void;
  openPerson: (href: string) => void;
  copy: (text: string) => void;
  /** Absent while nothing can take a report. */
  report?: (messageId: number) => void;
  /** A message of mine that did not go: the same words again, other words, or none. */
  retry: (retryKey: string | null) => void;
  edit: (retryKey: string | null) => void;
  discard: (retryKey: string | null) => void;
  /** Web: this message's button has focus, so it is the one Tab comes back to. */
  focusMenu: (key: string) => void;
};

export type ThreadMessageProps = {
  row: ThreadRowVM;
  actions: ThreadActions;
  /** The time shows under the bubble, and its button beside it. */
  open: boolean;
  /** Web: Tab stops at this message's button. One per thread; arrow keys reach the others. */
  tabStop: boolean;
};

/** Finds the buttons on the web, for the arrow keys (MessageList.web.tsx). */
export const MENU_BUTTON_ID = 'message-options';

const web = Platform.OS === 'web';

/** Web: air under a row for what is drawn around a bubble, a focus ring above all. */
const RING_ROOM = 4;

/**
 * Web: a row out of view is neither laid out nor painted, and counts as one line high until it was
 * seen. A row that may be skipped cuts what leaves its box, so its box goes to the edges of the
 * page and a little under the row.
 */
const skippedOutOfView = (padX: number) =>
  ({
    contentVisibility: 'auto',
    containIntrinsicSize: 'auto 60px',
    marginHorizontal: -padX,
    paddingHorizontal: padX,
    marginBottom: -RING_ROOM,
    paddingBottom: RING_ROOM,
  }) as unknown as ViewStyle;

/**
 * One row of the thread: the day that starts here, then a system line, or a bubble with its
 * "..." button, its time when it was pressed, its read line and its "Not sent" line.
 *
 * The button opens the message's menu, as a long press does. It is there for the open message;
 * on the web also for the one under the mouse or with keyboard focus, and always for a screen
 * reader. On a phone a screen reader uses the bubble itself (Bubble.tsx).
 *
 * Spacing: 4px inside a run, 12px before a new one.
 */
export const ThreadMessage = memo(function ThreadMessage({ row, actions, open, tabStop }: ThreadMessageProps) {
  const theme = useTheme();
  const { item, day, position } = row;
  const joins = position === 'middle' || position === 'last';
  return (
    <View style={[web ? skippedOutOfView(theme.space[4]) : null, { paddingTop: theme.space[joins ? 1 : 3] }]}>
      {day ? <DateDivider label={day} /> : null}
      {item.type === 'system' ? (
        <SystemLine text={item.text} />
      ) : (
        <Message item={item} position={position} actions={actions} open={open} tabStop={tabStop} />
      )}
    </View>
  );
});

type MessageProps = Omit<ThreadMessageProps, 'row'> & { item: BubbleItemVM; position: ThreadRowVM['position'] };

function Message({ item, position, actions, open, tabStop }: MessageProps) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const mine = item.kind === 'mine';
  const named = position === 'single' || position === 'first';
  const { senderHref, messageId } = item;
  const openMenu = () => actions.openMenu(item);
  const shown = open || hovered || focused;

  const spokenActions: BubbleAction[] = [{ label: chatCopy.message.copy, run: () => actions.copy(item.text) }];
  if (!mine && messageId !== null && actions.report) {
    spokenActions.push({ label: chatCopy.message.report, run: () => actions.report?.(messageId) });
  }

  const hover = (now: boolean) => (e: PointerEvent) => {
    if (e.nativeEvent.pointerType === 'mouse') setHovered(now);
  };

  return (
    <View>
      <View
        style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'center', gap: theme.space[1] }}
        {...(web ? { onPointerEnter: hover(true), onPointerLeave: hover(false) } : null)}
      >
        <Bubble
          kind={item.kind}
          text={item.text}
          author={spokenAuthor(item)}
          time={clockLabel(item.sentAt)}
          position={position}
          failed={item.failed}
          senderName={named ? item.senderName : undefined}
          senderFace={named ? item.senderFace : undefined}
          senderLabel={item.senderLabel}
          onPressSender={senderHref ? () => actions.openPerson(senderHref) : undefined}
          onPress={() => actions.toggleTime(item.key)}
          onOpenMenu={openMenu}
          onPressLink={actions.openLink}
          actions={spokenActions}
        />
        {web || open ? (
          <Touchable
            onPress={openMenu}
            feedback="quiet"
            accessibilityLabel={messageMenuLabel(item)}
            testID={MENU_BUTTON_ID}
            tabIndex={web && !tabStop ? -1 : undefined}
            onFocus={() => {
              setFocused(true);
              actions.focusMenu(item.key);
            }}
            onBlur={() => setFocused(false)}
            style={[
              styles.menuButton,
              { width: theme.layout.minTouch, height: theme.layout.minTouch, borderRadius: theme.radius.pill },
              shown ? null : styles.unseen,
            ]}
          >
            <Icon icon={icons.more} size="sm" color="onSurfaceVariant" />
          </Touchable>
        ) : null}
      </View>
      {open && !item.failed ? <ReadReceipt text={clockLabel(item.sentAt)} side={mine ? 'right' : 'left'} /> : null}
      {item.receipt ? <ReadReceipt text={item.receipt} /> : null}
      {item.notSent ? <NotSentNotice line={item.notSent.line} actions={wayOut(item, actions)} /> : null}
    </View>
  );
}

/** "Try again" or "Edit", where one of them can help, and always "Discard". */
function wayOut({ notSent, retryKey }: BubbleItemVM, { retry, edit, discard }: ThreadActions) {
  const words = chatCopy.notSent;
  const fix = {
    again: [{ label: words.again, onPress: () => retry(retryKey) }],
    edit: [{ label: words.edit, onPress: () => edit(retryKey) }],
  };
  return [...(notSent?.fix ? fix[notSent.fix] : []), { label: words.discard, onPress: () => discard(retryKey) }];
}

const styles = StyleSheet.create({
  menuButton: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  // Not drawn, but a screen reader and the Tab key find it. A finger on the empty space does not.
  unseen: { opacity: 0, pointerEvents: 'none' },
});
