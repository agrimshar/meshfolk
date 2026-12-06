import { useCallback, useLayoutEffect, useRef, type ReactElement, type Ref } from 'react';
import { ActivityIndicator, FlatList, View, type ListRenderItemInfo } from 'react-native';

import { Bubble, NotSentNotice, ReadReceipt, SystemLine, TypingDots } from '@/components';
import { useTheme } from '@/theme';

import type { ChatItemVM, ChatModel } from './hooks';

/**
 * The thread (.mf-thread): an inverted FlatList, so it is anchored to the bottom (design
 * decision 14). Index 0 is the newest message, drawn lowest. In an inverted list the
 * header is drawn at the bottom and the footer at the top:
 * - header (bottom): <TypingDots>, 8px under the newest message;
 * - footer (top): the first-hello line of a new direct chat (18), or a spinner while an
 *   older page loads.
 * The content padding is inverted too: paddingTop is the space under the newest message
 * (`bottomClearance`, which clears the floating composer) and paddingBottom the 16px at the top.
 *
 * The read receipt shows under my newest message only while nothing newer follows it.
 *
 * Spacing as drawn: 8px between items (.mf-thread gap). Inside one item the bubble, its
 * read receipt and its not-sent notice also sit 8px apart; the receipt and the notice pull
 * themselves up 2px (their own margins), as in the frames.
 */
export type ChatThreadProps = {
  items: ChatItemVM[];
  topLine: string | null;
  typing: ChatModel['typing'];
  retry: ChatModel['retry'];
  /** A group chat sender line was pressed (F14): open that profile (useChat().openPerson). */
  openPerson: ChatModel['openPerson'];
  loadOlder: () => void;
  loadingOlder: boolean;
  /** Space under the newest message: the composer's height + its distance from the bottom + 16. */
  bottomClearance: number;
  ref?: Ref<FlatList<ChatItemVM>>;
};

export function ChatThread({
  items,
  topLine,
  typing,
  retry,
  openPerson,
  loadOlder,
  loadingOlder,
  bottomClearance,
  ref,
}: ChatThreadProps) {
  const theme = useTheme();
  // useChat() makes a new retry() on every render (every keystroke in the composer). Keep the
  // latest one in a ref so renderItem stays the same and the bubbles do not re-render.
  const latestRetry = useRef(retry);
  const latestOpen = useRef(openPerson);
  useLayoutEffect(() => {
    latestRetry.current = retry;
    latestOpen.current = openPerson;
  });

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ChatItemVM>): ReactElement => {
      if (item.type === 'system') return <SystemLine text={item.text} />;
      return (
        <View style={{ gap: theme.space[2] }}>
          <Bubble
            kind={item.kind}
            text={item.text}
            senderName={item.senderName}
            senderFace={item.senderFace}
            failed={item.failed}
            senderLabel={item.senderLabel}
            onPressSender={item.senderHref ? () => latestOpen.current(item.senderHref!) : undefined}
          />
          {item.receipt ? <ReadReceipt text={item.receipt} /> : null}
          {item.failed ? <NotSentNotice onRetry={() => latestRetry.current(item.retryKey)} /> : null}
        </View>
      );
    },
    [theme],
  );

  return (
    <FlatList
      ref={ref}
      data={items}
      inverted
      keyExtractor={keyOf}
      renderItem={renderItem}
      ItemSeparatorComponent={Gap}
      ListHeaderComponent={
        typing ? (
          <View style={{ paddingTop: theme.space[2] }}>
            <TypingDots name={typing.name} />
          </View>
        ) : undefined
      }
      ListFooterComponent={
        loadingOlder ? (
          <View style={{ alignItems: 'center', paddingBottom: theme.space[2] }}>
            <ActivityIndicator color={theme.colors.onSurfaceVariant} accessibilityLabel="Loading" />
          </View>
        ) : topLine ? (
          <SystemLine text={topLine} />
        ) : undefined
      }
      onEndReached={loadOlder}
      onEndReachedThreshold={0.5}
      contentContainerStyle={{
        paddingHorizontal: theme.space[4],
        paddingTop: bottomClearance,
        paddingBottom: theme.space[4],
      }}
      style={{ flex: 1 }}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    />
  );
}

function keyOf(item: ChatItemVM) {
  return item.key;
}

function Gap() {
  const theme = useTheme();
  return <View style={{ height: theme.space[2] }} />;
}
