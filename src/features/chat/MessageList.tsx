import { useCallback, useImperativeHandle, useRef, type ReactElement, type ReactNode, type Ref } from 'react';
import { FlatList, type ListRenderItemInfo } from 'react-native';

import { dragDismiss } from '@/components';
import { useTheme } from '@/theme';

import type { ThreadRowVM } from './thread';

/** What the chat screen may do with the thread: `scrollToOffset({ offset: 0 })` goes to the newest message. */
export type MessageListHandle = {
  scrollToOffset: (to: { offset: number; animated?: boolean }) => void;
  /** Web: scrolls down by so many px, as a wheel does. */
  scrollBy?: (px: number) => void;
};

export type MessageListProps = {
  /** Newest first. */
  rows: ThreadRowVM[];
  renderRow: (row: ThreadRowVM) => ReactElement;
  /** Above the oldest message. */
  top: ReactNode;
  /** Under the newest message. */
  bottom: ReactNode;
  /** The end of the loaded messages is near. Called more often than there is something to load. */
  onNearTop: () => void;
  /** Where the composer's own space begins (web: the thread fades out under it). */
  bottomClearance: number;
  /** Space under the newest message: as much, or more while a toast shows. */
  room: number;
  /** I scrolled away from the newest message (true), or came back to it. */
  onAway: (away: boolean) => void;
  ref?: Ref<MessageListHandle>;
};

/**
 * The scrolling part of a thread, anchored to its newest message (design decision 14).
 * iOS and Android: an inverted FlatList, so index 0 is drawn lowest, the header is drawn at the
 * bottom, the footer at the top, and `paddingTop` is the space under the newest message. What I
 * read stays where it is when a new message comes, unless I am at the newest one already.
 * The web has its own (MessageList.web.tsx).
 */
export function MessageList({ rows, renderRow, top, bottom, onNearTop, room, onAway, ref }: MessageListProps) {
  const theme = useTheme();
  const list = useRef<FlatList<ThreadRowVM>>(null);
  useImperativeHandle(ref, () => ({ scrollToOffset: (to) => list.current?.scrollToOffset(to) }), []);
  const renderItem = useCallback(({ item }: ListRenderItemInfo<ThreadRowVM>) => renderRow(item), [renderRow]);

  return (
    <FlatList
      ref={list}
      data={rows}
      inverted
      keyExtractor={keyOf}
      renderItem={renderItem}
      ListHeaderComponent={<>{bottom}</>}
      ListFooterComponent={<>{top}</>}
      onEndReached={onNearTop}
      onEndReachedThreshold={0.5}
      maintainVisibleContentPosition={HOLD}
      // More than half a screen above the newest message.
      onScroll={({ nativeEvent: { contentOffset, layoutMeasurement } }) => onAway(contentOffset.y > layoutMeasurement.height / 2)}
      scrollEventThrottle={100}
      contentContainerStyle={{
        paddingHorizontal: theme.space[4],
        paddingTop: room,
        paddingBottom: theme.space[1],
      }}
      style={{ flex: 1 }}
      keyboardDismissMode={dragDismiss}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    />
  );
}

/** Near the newest message a new one scrolls into view; further up the list holds its place. */
const HOLD = { minIndexForVisible: 0, autoscrollToTopThreshold: 80 };

const keyOf = (row: ThreadRowVM) => row.item.key;
