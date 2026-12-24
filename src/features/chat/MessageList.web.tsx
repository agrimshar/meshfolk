import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View, type KeyDownEvent, type ScrollViewInstance } from 'react-native';

import { fadeMask } from '@/components';
import { useReducedMotion, useTheme } from '@/theme';

import { chatCopy } from './model';
import type { MessageListProps } from './MessageList';
import { MENU_BUTTON_ID } from './ThreadMessage';

export type { MessageListHandle, MessageListProps } from './MessageList';

/**
 * The web's MessageList. The page holds the messages in the order they are read, oldest first,
 * in a `log` named "Messages"; an inverted list would hand a screen reader the newest first and
 * upside down. `column-reverse` on the scroller keeps the end in view as the browser's own rest
 * position: scrollTop is 0 at the newest message and negative above it, so loading older ones
 * moves nothing.
 *
 * The log is not live: a browser would also read out the older messages as they load, and my
 * own. ChatThread says what is new.
 *
 * A finger that drags the thread closes the phone's keyboard, as in the app. A wheel or a key
 * that scrolls it leaves the composer its focus.
 *
 * More room at the foot (a longer composer, a toast) moves nothing that I read further up. At the
 * newest message the thread moves out of a toast's way and back, in a glide.
 *
 * It fades out under the header and behind the composer, so no message is cut there. The fade would
 * take the log's focus ring with it, so the ring is a box of its own.
 *
 * Keyboard: the log takes focus, so arrow keys scroll it. Its messages' "..." buttons are one Tab
 * stop, the last one used or the newest; Up, Down, Home and End move between them.
 */
export function MessageList({ rows, renderRow, top, bottom, onNearTop, bottomClearance, room, onAway, ref }: MessageListProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  const scroller = () => scroll.current?.getScrollableNode() as HTMLElement | undefined;

  // The chat screen goes to the end as it sends, before my new message is here. The browser would
  // hold the place that was at the end; so go there again when the message is.
  const wentToEnd = useRef(0);
  const newest = rows[0]?.item.key;
  useImperativeHandle(
    ref,
    () => ({
      scrollToOffset: ({ offset, animated = true }) => {
        wentToEnd.current = offset === 0 ? Date.now() : 0;
        scroll.current?.scrollTo({ y: -offset, animated: animated && !reduceMotion });
      },
      scrollBy: (px) => scroller()?.scrollBy({ top: px }),
    }),
    [reduceMotion],
  );
  useLayoutEffect(() => {
    if (Date.now() - wentToEnd.current > A_MOMENT_MS) return;
    wentToEnd.current = 0;
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [newest]);

  const foot = useRef({ room, bottomClearance });
  useLayoutEffect(() => {
    const node = scroller();
    const more = room - foot.current.room;
    const forToast = bottomClearance === foot.current.bottomClearance;
    foot.current = { room, bottomClearance };
    if (!node || more === 0) return;
    if (node.scrollTop < 0) node.scrollTop -= more;
    else if (forToast && !reduceMotion) {
      node.firstElementChild?.animate([{ transform: `translateY(${more}px)` }, { transform: 'none' }], {
        duration: theme.motion.durations.reflow,
        easing: 'ease-out',
      });
    }
  }, [room, bottomClearance, reduceMotion, theme]);

  const checkTop = () => {
    const node = scroller();
    if (node && node.scrollHeight - node.clientHeight - Math.abs(node.scrollTop) < node.clientHeight / 2) onNearTop();
  };
  // A page that does not fill the window gives no scroll event to load the next one.
  useEffect(checkTop, [rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const [ring, setRing] = useState(false);
  const { listFadeMaskTop, threadFadeMask } = theme.layout;
  // Down to 16px above the composer everything shows; behind the middle of it nothing does.
  const underComposer = bottomClearance > theme.space[4];
  const mask = underComposer ? threadFadeMask(bottomClearance - theme.space[4], bottomClearance / 2) : listFadeMaskTop;

  const onScroll = () => {
    checkTop();
    const node = scroller();
    // More than half a screen above the newest message.
    if (node) onAway(Math.abs(node.scrollTop) > node.clientHeight / 2);
  };

  return (
    <View style={styles.fill}>
      <ScrollView
        ref={scroll}
        role="log"
        aria-live="off"
        aria-label={chatCopy.thread.label}
        tabIndex={0}
        onFocus={() => setRing(Boolean(scroller()?.matches(':focus-visible')))}
        onBlur={() => setRing(false)}
        onScroll={onScroll}
        scrollEventThrottle={100}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={[styles.scroller, fadeMask(mask)]}
      >
        <View
          onKeyDown={moveBetweenMenus}
          onTouchMove={Keyboard.dismiss}
          style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[1], paddingBottom: room }}
        >
          {top}
          {[...rows].reverse().map(renderRow)}
          {bottom}
        </View>
      </ScrollView>
      {ring ? <View style={[StyleSheet.absoluteFill, styles.ring, { borderWidth: theme.stroke.selected, borderColor: theme.colors.accent }]} /> : null}
    </View>
  );
}

/** My own message is in the list at once. One that comes later finds me wherever I have scrolled to. */
const A_MOMENT_MS = 1000;

function moveBetweenMenus(e: KeyDownEvent) {
  const { key } = e.nativeEvent as unknown as KeyboardEvent;
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
  const thread = e.currentTarget as unknown as HTMLElement;
  const buttons = Array.from(thread.querySelectorAll<HTMLElement>(`[data-testid="${MENU_BUTTON_ID}"]`));
  const at = buttons.indexOf(e.target as unknown as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const to = key === 'Home' ? 0 : key === 'End' ? buttons.length - 1 : at + (key === 'ArrowUp' ? -1 : 1);
  buttons[to]?.focus();
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  scroller: { flex: 1, flexDirection: 'column-reverse', outlineWidth: 0 },
  ring: { pointerEvents: 'none' },
});
