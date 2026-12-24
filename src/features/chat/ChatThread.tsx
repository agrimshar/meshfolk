import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';

import { StatusText, SystemLine, TypingDots, usePopupSwitch, useToast } from '@/components';
import { haptics } from '@/lib/haptics';
import { copyText } from '@/shell/copyText';
import { useTheme } from '@/theme';

import type { ChatModel } from './hooks';
import { MessageList, type MessageListHandle } from './MessageList';
import { chatCopy } from './model';
import { NewestButton } from './NewestButton';
import { MessageMenuPopup } from './popups/MessageMenuPopup';
import { OpenLinkPopup } from './popups/OpenLinkPopup';
import { messageMenu, newestFromOthers, steadyRows, threadNews, type BubbleItemVM, type ChatItemVM, type ThreadRowVM } from './thread';
import { ThreadMessage, type ThreadActions } from './ThreadMessage';

/**
 * The thread (.mf-thread): days, runs of one person's messages (threadRows), and everything a
 * person can do with one message.
 *
 * - A press on a bubble shows its time and its "..." button; another press, or a press on
 *   another bubble, hides them.
 * - The button or a long press opens the message's menu: Open link, Copy, View profile, Report
 *   message. The menu and the "Open this link?" popup are this component's own.
 * - A link never opens at once: the popup shows the full address first.
 * - While the chat is the screen in front, a screen reader hears each new message of somebody
 *   else, and a message of mine that failed (threadNews).
 *
 * Under the newest message: <TypingDots>, then `starters` (the first words of a new chat). Above
 * the oldest: the first-hello line of a new direct chat (18), or a spinner while an older page loads.
 *
 * Scrolled up by more than half a screen: a round button leads back to the newest message
 * (NewestButton), with the app's dot once somebody has written meanwhile.
 */
export type ChatThreadProps = {
  items: ChatItemVM[];
  topLine: string | null;
  typing: ChatModel['typing'];
  /** For a message of mine that did not go. */
  retry: ChatModel['retry'];
  edit: ChatModel['edit'];
  discard: ChatModel['discard'];
  /** A sender line, or "View Sam's profile", was pressed (F14): open that profile (useChat().openPerson). */
  openPerson: ChatModel['openPerson'];
  /**
   * "Report message" was chosen for a message of somebody else. Called once this component's
   * menu is gone, so the report popup can open at once. Without it nothing offers a report.
   */
  onReport?: (messageId: number) => void;
  loadOlder: () => void;
  loadingOlder: boolean;
  /** Under the newest message. */
  starters?: ReactNode;
  /** The composer's height + its distance from the bottom + 16. The thread fades out under this. */
  bottomClearance: number;
  /** Space under the newest message: bottomClearance, or more while a toast shows. */
  room: number;
  ref?: Ref<MessageListHandle>;
};

type Open = { kind: 'menu'; item: BubbleItemVM } | { kind: 'link'; url: string } | { kind: 'report'; messageId: number };
const openKey = (open: Open) => (open.kind === 'menu' ? `menu:${open.item.key}` : open.kind === 'link' ? `link:${open.url}` : 'report');

export function ChatThread({
  items,
  topLine,
  typing,
  retry,
  edit,
  discard,
  openPerson,
  onReport,
  loadOlder,
  loadingOlder,
  starters,
  bottomClearance,
  room,
  ref,
}: ChatThreadProps) {
  const theme = useTheme();
  const toast = useToast();
  const news = useThreadNews(items);
  // "Today" becomes "Yesterday" with the first render after midnight.
  const today = new Date().toDateString();
  const [rowsOf] = useState(steadyRows);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => rowsOf(items), [rowsOf, items, today]);

  const [timeOf, setTimeOf] = useState<string | null>(null);
  const [lastMenu, setLastMenu] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const popup = usePopupSwitch(open, openKey);
  const close = useCallback(() => setOpen(null), []);

  // useChat() makes new callbacks on every render (every keystroke in the composer). Keep the
  // latest ones in a ref, so `actions` stays one object and the rows do not render again.
  const latest = useRef({ retry, edit, discard, openPerson, onReport });
  useLayoutEffect(() => {
    latest.current = { retry, edit, discard, openPerson, onReport };
  });
  const canReport = onReport !== undefined;
  const actions = useMemo<ThreadActions>(() => {
    const report = (messageId: number) => setOpen({ kind: 'report', messageId });
    return {
      toggleTime: (key) => setTimeOf((now) => (now === key ? null : key)),
      openMenu: (item) => {
        haptics.light();
        setOpen({ kind: 'menu', item });
      },
      openLink: (url) => setOpen({ kind: 'link', url }),
      openPerson: (href) => {
        setOpen(null);
        latest.current.openPerson(href);
      },
      copy: (text) => {
        setOpen(null);
        void copyText(text).then((done) =>
          done ? toast.show(chatCopy.message.copied) : toast.show(chatCopy.message.copyFailed, { problem: true }),
        );
      },
      ...(canReport ? { report } : null),
      retry: (key) => latest.current.retry(key),
      edit: (key) => latest.current.edit(key),
      discard: (key) => latest.current.discard(key),
      focusMenu: setLastMenu,
    };
  }, [toast, canReport]);

  // The menu has left the screen: hand over to the report popup, which is not ours.
  const reporting = popup.mounted?.kind === 'report' ? popup.mounted.messageId : null;
  if (reporting !== null && open?.kind === 'report') setOpen(null);
  useEffect(() => {
    if (reporting !== null) latest.current.onReport?.(reporting);
  }, [reporting]);

  const visitLink = (url: string) => {
    close();
    Linking.openURL(url).catch(() => toast.show(chatCopy.link.failed, { problem: true }));
  };

  const newest = rows.find((row) => row.item.type === 'bubble')?.item.key;
  const tabStop = rows.some((row) => row.item.key === lastMenu) ? lastMenu : newest;
  const renderRow = useCallback(
    (row: ThreadRowVM) => (
      <ThreadMessage
        key={row.item.key}
        row={row}
        actions={actions}
        open={row.item.key === timeOf}
        tabStop={row.item.key === tabStop}
      />
    ),
    [actions, timeOf, tabStop],
  );

  // Scrolled up: since which message of somebody else. Null at the newest message.
  const newestTheirs = newestFromOthers(items);
  const [awaySince, setAwaySince] = useState<number | null>(null);
  const onAway = (away: boolean) => setAwaySince((since) => (away ? (since ?? newestTheirs) : null));
  const fresh = awaySince !== null && newestTheirs > awaySince;
  const list = useRef<MessageListHandle>(null);
  useImperativeHandle(ref, () => ({ scrollToOffset: (to) => list.current?.scrollToOffset(to) }), []);

  let top: ReactNode = null;
  if (loadingOlder) {
    top = (
      <View style={{ alignItems: 'center', paddingTop: theme.space[3] }}>
        <ActivityIndicator color={theme.colors.onSurfaceVariant} accessibilityLabel="Loading" />
      </View>
    );
  } else if (topLine) top = <SystemLine text={topLine} />;

  return (
    <View style={styles.fill}>
      <MessageList
        ref={list}
        rows={rows}
        renderRow={renderRow}
        top={top}
        bottom={
          <>
            {typing ? (
              <View style={{ paddingTop: theme.space[3] }}>
                <TypingDots name={typing.name} />
              </View>
            ) : null}
            {starters}
          </>
        }
        onNearTop={loadOlder}
        onAway={onAway}
        bottomClearance={bottomClearance}
        room={room}
      />
      {awaySince === null ? null : (
        <NewestButton
          fresh={fresh}
          bottom={room}
          onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
          onWheel={(by) => list.current?.scrollBy?.(by)}
        />
      )}
      <StatusText spokenOnly>{news}</StatusText>
      {popup.mounted?.kind === 'menu' ? (
        <MessageMenuPopup
          visible={popup.visible}
          menu={messageMenu(popup.mounted.item)}
          onClose={close}
          onCopy={actions.copy}
          onOpenLink={actions.openLink}
          onOpenPerson={actions.openPerson}
          onReport={actions.report}
        />
      ) : null}
      {popup.mounted?.kind === 'link' ? (
        <OpenLinkPopup visible={popup.visible} url={popup.mounted.url} onClose={close} onOpen={visitLink} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, minHeight: 0 } });

/** Long enough for a screen reader to have picked the words up. Then the same words are news again. */
const NEWS_MS = 5000;

/** What to say about the newest change of an open thread, or null. While another screen is in front it waits. */
function useThreadNews(items: ChatItemVM[]): string | null {
  const focused = useIsFocused();
  const [before, setBefore] = useState(items);
  const [news, setNews] = useState<string | null>(null);
  if (focused && before !== items) {
    setBefore(items);
    const words = threadNews(before, items);
    if (words) setNews(words);
  }
  useEffect(() => {
    if (!news) return undefined;
    const timer = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [news]);
  return news;
}
