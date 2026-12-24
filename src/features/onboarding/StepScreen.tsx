import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';

import { Screen, StatusText, useFrameInsets, useKeyboardScrollToEnd } from '@/components';
import { useTheme } from '@/theme';

/**
 * Web: the keyboard made the page shorter, and the field someone types in may now be under the
 * foot. The end of the content first (its hint and what comes after it), then the field itself.
 */
function showField(area: ScrollViewInstance | null) {
  if (Platform.OS !== 'web') return;
  const node: unknown = area?.getScrollableNode();
  const field = document.activeElement;
  if (!(node instanceof HTMLElement) || !(field instanceof HTMLElement) || !node.contains(field)) return;
  if (!field.matches('input, textarea')) return;
  area?.scrollToEnd({ animated: false });
  field.scrollIntoView({ block: 'nearest' });
}

/** The first line of every step, from the top of the frame. */
const TOP = 48;

/**
 * The frame of the three steps: the content scrolls, and the filled button stays at the foot,
 * above the keyboard, with what went wrong over it. A line over the foot while more is below it, so
 * a field that is cut there does not look like the end. `end` keeps the last thing in view while the
 * keyboard is up (a field at the end of the content). While `follow` is set the end stays in view as
 * the content grows (words arriving from the mic); each new value goes there at once.
 */
export function StepScreen({
  children,
  foot,
  error,
  end = false,
  follow = null,
}: {
  children: ReactNode;
  foot: ReactNode;
  error: string | null;
  end?: boolean;
  follow?: string | null;
}) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const none = useRef<ScrollViewInstance>(null);
  const [below, setBelow] = useState(false);
  const room = useRef({ view: 0, content: 0, y: 0 });
  const measure = (part: Partial<typeof room.current>) => {
    Object.assign(room.current, part);
    const { view, content, y } = room.current;
    setBelow(content - view - y > theme.space[4]);
  };
  useKeyboardScrollToEnd(end ? scroll : none);
  // A ref, and a handler that is always there: on the web one that comes later is never called.
  const following = useRef(false);
  useEffect(() => {
    following.current = follow !== null;
    if (follow !== null) scroll.current?.scrollToEnd({ animated: true });
  }, [follow]);
  return (
    <Screen top={0} bottom={24} padX={24} keyboard>
      <ScrollView
        ref={scroll}
        onLayout={(e) => {
          const { height } = e.nativeEvent.layout;
          if (end && height < room.current.view) showField(scroll.current);
          measure({ view: height });
        }}
        onScroll={(e) => measure({ y: e.nativeEvent.contentOffset.y })}
        scrollEventThrottle={32}
        onContentSizeChange={(_, content) => {
          measure({ content });
          if (following.current) scroll.current?.scrollToEnd({ animated: true });
        }}
        // To the edges of the window: nothing is cut in the middle of the paper, nor a focus ring at the sides.
        style={{ flex: 1, marginTop: -frame.top(0), marginHorizontal: -theme.space[6] }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: frame.top(TOP), paddingHorizontal: theme.space[6], paddingBottom: theme.space[4] }}
        keyboardShouldPersistTaps="handled"
        /* Web: see Screen (on-drag would blur the field on any scroll). */
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <View
        style={{
          gap: theme.space[2],
          marginHorizontal: -theme.space[6],
          paddingHorizontal: theme.space[6],
          paddingTop: theme.space[3],
          borderTopWidth: theme.stroke.hairline,
          borderTopColor: below ? theme.colors.outline : 'transparent',
        }}
      >
        <StatusText tone="danger" align="center">
          {error}
        </StatusText>
        {foot}
      </View>
    </Screen>
  );
}
