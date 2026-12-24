import { memo } from 'react';
import { ActivityIndicator, FlatList, Platform, StyleSheet, View } from 'react-native';

import { Avatar, AvatarStack, CardGround, EmptyState, fadeMask, PersonRow, ScreenState } from '@/components';
import type { ChatRowVM } from '@/features/chat/chatList';
import { useTheme } from '@/theme';

import { NoChats } from './NoChats';
import { useChatsSegment } from './useChatsSegment';

/** 31-InboxChats: the chats card sits 20px under the segments (no 20px space token). */
const CHATS_TOP = 20;

/**
 * The Chats segment of Inbox (31, 32): my chats, newest first. InboxScreen shows it; it needs
 * nothing from it. One card of rows, as drawn, each row painting its own piece of it, so a long
 * list draws only what is on the screen; the next page loads before its end is reached.
 *
 * A row: who, who introduced whom (group chats), the last line, or in red the message of mine that
 * did not go; at its end when, a dot while there is something new, a crossed bell when muted.
 */
export function ChatsSegment() {
  const c = useChatsSegment();
  const { colors, layout, space } = useTheme();
  if (c.status === 'loading') return <ScreenState state="loading" shape="card" />;
  if (c.status === 'error') return <ScreenState state="error" message={c.error} onRetry={c.retry} />;
  if (c.empty?.action) return <EmptyState scene="coffee" title={c.empty.title} body={c.empty.body} primaryAction={c.empty.action} />;
  if (c.empty) return <NoChats {...c.empty} />;
  const last = c.rows.length - 1;
  return (
    <FlatList
      data={c.rows}
      keyExtractor={keyOf}
      renderItem={({ item, index }) => <ChatRow row={item} first={index === 0} last={index === last} open={c.open} />}
      onEndReached={c.loadMore}
      onEndReachedThreshold={1}
      ListFooterComponent={c.loadingMore ? <ActivityIndicator color={colors.onSurface} style={{ marginTop: space[4] }} /> : undefined}
      initialNumToRender={12}
      windowSize={9}
      showsVerticalScrollIndicator={false}
      style={[styles.list, { marginHorizontal: -space[4] }, Platform.OS === 'web' ? fadeMask(layout.listFadeMask) : null]}
      contentContainerStyle={{ paddingTop: CHATS_TOP, paddingHorizontal: space[4], paddingBottom: layout.tabBarClearance }}
    />
  );
}

const keyOf = (row: ChatRowVM) => row.id;

type ChatRowProps = { row: ChatRowVM; first: boolean; last: boolean; open: (row: ChatRowVM) => void };

const ChatRow = memo(function ChatRow({ row, first, last, open }: ChatRowProps) {
  const { colors, radius, space } = useTheme();
  return (
    <CardGround>
      <View
        style={[
          { backgroundColor: colors.surfaceContainer, paddingHorizontal: space[6] },
          first ? { paddingTop: space[1], borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg } : null,
          last ? { paddingBottom: space[1], borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg } : null,
        ]}
      >
        <PersonRow
          first={first}
          leading={row.faces.length === 1 ? <Avatar face={row.faces[0]} /> : <AvatarStack faces={row.faces} />}
          title={row.title}
          note={row.intro ?? undefined}
          subtitle={row.subtitle}
          subtitleTone={row.failed ? 'danger' : undefined}
          time={row.time}
          unread={row.unread}
          muted={row.muted}
          accessibilityLabel={row.accessibilityLabel}
          onPress={() => open(row)}
        />
      </View>
    </CardGround>
  );
});

const styles = StyleSheet.create({ list: { flex: 1, minHeight: 0 } });
