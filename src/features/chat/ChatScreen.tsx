import { useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Banner, ChatHeader, Composer, icons, Screen, SystemLine, useFrameInsets } from '@/components';
import { OFFLINE_BANNER } from '@/lib/errors';
import { useTheme } from '@/theme';

import { ChatThread } from './ChatThread';
import { useChat, type ChatItemVM } from './hooks';
import { ChatPopups } from './popups/ChatPopups';
import { ChatLoading, ChatProblem } from './states';

/**
 * Direct and group chat (13, 18, 26, 33, 41, 42, 49, 57). Route: app/chat/[id].tsx, outside
 * the tabs (no tab bar).
 *
 * <Screen top 56, padX 0>: the header, the offline banner when offline, then the thread
 * (ChatThread, an inverted list that fills the rest and runs under the composer). The
 * glass composer floats 28px above the bottom; after I left a group chat there is none.
 * In a direct chat where I may not send (a both-ways removal or a block, fixes F20 and
 * brief 03 D15) the composer's place holds one SystemLine, "You're not connected. Scan each
 * other's code in person to connect again.", in the flow under the thread, 8px below it and
 * 28px above the bottom; the history stays readable. ChatPopups holds the menus (group 41,
 * direct F14), "People in this chat", Report, Remove, Block, Delete chat and Leave.
 *
 * Keyboard: on iOS and Android a KeyboardAvoidingView lifts the whole screen, set so the
 * composer rests 8px above the keyboard. On web the page is as tall as what shows above
 * the keyboard (Chrome on Android by itself, iOS Safari through followWebKeyboard in
 * src/theme/web.ts): the header stays at the top, the composer rests its 28px above the
 * keyboard or Safari's address pill, and the thread keeps the newest message above it.
 */
export function ChatScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const m = useChat(id);
  const theme = useTheme();
  const frame = useFrameInsets();
  const list = useRef<FlatList<ChatItemVM>>(null);

  const composerBottom = frame.bottom(theme.layout.composerBottom);
  // One line: the composer is 64 tall (48 input + 8 padding each side), so the thread ends
  // 108px above the bottom on a phone the size of the frames. Composer reports its real
  // height as it grows (onHeightChange), so the newest message stays 16px above it.
  const [composerHeight, setComposerHeight] = useState(
    theme.layout.composerClearance - theme.layout.composerBottom - theme.space[4],
  );
  const composer = m.status === 'ready' ? m.composerProps : null;
  const notConnected = m.status === 'ready' ? m.notConnectedLine : null;
  const bottomClearance = composer
    ? composerBottom + composerHeight + theme.space[4]
    : notConnected
      ? theme.space[2]
      : composerBottom;

  let body: ReactNode;
  if (m.status === 'ready') {
    body = (
      <ChatThread
        ref={list}
        items={m.items}
        topLine={m.topLine}
        typing={m.typing}
        retry={m.retry}
        openPerson={m.openPerson}
        loadOlder={m.loadOlder}
        loadingOlder={m.loadingOlder}
        bottomClearance={bottomClearance}
      />
    );
  } else if (m.status === 'loading') {
    body = <ChatLoading />;
  } else {
    body = <ChatProblem text={m.error ?? ''} onRetry={m.status === 'error' ? m.reload : undefined} />;
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'web' ? undefined : 'padding'}
      // Negative: lift by the keyboard's height less the composer's resting gap, so the
      // composer ends up space-2 above the keyboard instead of 28px.
      keyboardVerticalOffset={-(composerBottom - theme.space[2])}
      style={styles.fill}
    >
      <Screen top={56} padX={0}>
        <ChatHeader {...m.headerProps} />
        {m.offline ? (
          <View style={{ paddingHorizontal: theme.space[4], paddingBottom: theme.space[2] }}>
            <Banner icon={icons.offline} text={OFFLINE_BANNER} />
          </View>
        ) : null}
        {body}
        {notConnected ? (
          <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[2], paddingBottom: composerBottom - theme.space[2] }}>
            <SystemLine text={notConnected} />
          </View>
        ) : null}
        {composer ? (
          <View style={[StyleSheet.absoluteFill, styles.passThrough]}>
            <Composer
              {...composer}
              onHeightChange={setComposerHeight}
              onSend={(text) => {
                composer.onSend(text);
                // My new message is at the bottom: go there, even if I had scrolled up.
                list.current?.scrollToOffset({ offset: 0, animated: true });
              }}
            />
          </View>
        ) : null}
        <ChatPopups m={m} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The composer's wrapper covers the screen; touches outside the composer reach the thread.
  passThrough: { pointerEvents: 'box-none' },
});
