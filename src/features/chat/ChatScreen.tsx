import { useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Banner, ChatHeader, Composer, icons, Screen, ScreenState, SystemLine, useClearOfToast, useFrameInsets, useKeyboardHeight, useToastFloor } from '@/components';
import { useTheme } from '@/theme';

import { ChatStarters } from './ChatStarters';
import { ChatThread } from './ChatThread';
import { useChat } from './hooks';
import type { MessageListHandle } from './MessageList';
import { ChatPopups } from './popups/ChatPopups';

/**
 * Direct and group chat (13, 18, 26, 33, 41, 42, 49, 57). Route: app/chat/[id].tsx, outside
 * the tabs (no tab bar).
 *
 * <Screen top 56, padX 0>: the header, the offline banner when offline, then the thread
 * (ChatThread, an inverted list that fills the rest and runs under the composer). The
 * glass composer floats 28px above the bottom. Where I may not send its place holds one
 * SystemLine, in the flow under the thread, 8px below it and 28px above the bottom: "You're not
 * connected. Scan each other's code in person to connect again." (a direct chat after a both-ways
 * removal or a block, fixes F20 and brief 03 D15), or "You left this chat. You can still read it."
 * (a group chat). The history stays readable. A new chat offers first words at the end of the
 * thread (ChatStarters). ChatPopups holds every popup but a message's own menu.
 *
 * A toast stands over the composer, or over the line in its place. The thread ends over the toast
 * while it shows, so it lies on no message.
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
  const list = useRef<MessageListHandle>(null);

  const composerBottom = frame.bottom(theme.layout.composerBottom);
  // One line: the composer is 64 tall (48 input + 8 padding each side), so the thread ends
  // 108px above the bottom on a phone the size of the frames. Composer reports its real
  // height as it grows (onHeightChange), so the newest message stays 16px above it.
  const [composerHeight, setComposerHeight] = useState(
    theme.layout.composerClearance - theme.layout.composerBottom - theme.space[4],
  );
  const composer = m.status === 'ready' ? m.composerProps : null;
  const closed = m.status === 'ready' ? m.closedLine : null;
  const bottomClearance = composer
    ? composerBottom + composerHeight + theme.space[4]
    : closed
      ? theme.space[2]
      : composerBottom;

  const [closedHeight, setClosedHeight] = useState(0);
  useToastFloor(closed ? closedHeight : 0);
  const room = useRoomUnderThread(bottomClearance, closed ? closedHeight : 0, composerBottom - theme.space[2]);

  let body: ReactNode;
  if (m.status === 'ready') {
    body = (
      <ChatThread
        ref={list}
        items={m.items}
        topLine={m.topLine}
        typing={m.typing}
        retry={m.retry}
        edit={m.edit}
        discard={m.discard}
        openPerson={m.openPerson}
        onReport={m.reportMessage}
        loadOlder={m.loadOlder}
        loadingOlder={m.loadingOlder}
        starters={m.starters ? <ChatStarters starters={m.starters} /> : null}
        bottomClearance={bottomClearance}
        room={room}
      />
    );
  } else if (m.status === 'loading') {
    body = <ScreenState state="loading" shape="chat" foot="composer" />;
  } else {
    body = (
      <ScreenState
        state={m.status}
        message={m.error}
        onRetry={m.status === 'error' ? m.reload : undefined}
        onBack={m.headerProps.onBack}
        foot="composer"
      />
    );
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
            <Banner icon={icons.offline} text={m.offline} />
          </View>
        ) : null}
        {body}
        {closed ? (
          <View
            onLayout={(e) => setClosedHeight(e.nativeEvent.layout.height)}
            style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[2], paddingBottom: composerBottom - theme.space[2] }}
          >
            <SystemLine text={closed} />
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

/**
 * What the thread leaves free under its newest message: `clearance`, or more while a toast shows. A
 * toast counts from the bottom of the window, the thread from its own: `below` it stands the line in
 * place of the composer, and on iOS and Android the keyboard, less the `rest` that it takes back.
 */
function useRoomUnderThread(clearance: number, below: number, rest: number): number {
  const under = below + Math.max(0, useKeyboardHeight() - rest);
  return useClearOfToast(clearance + under) - under;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The composer's wrapper covers the screen; touches outside the composer reach the thread.
  passThrough: { pointerEvents: 'box-none' },
});
