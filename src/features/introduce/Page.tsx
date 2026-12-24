import { useRef, useState, type ReactNode } from 'react';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';

import { Screen, ScreenHeader, StatusText, useFrameInsets, useTitleFocus } from '@/components';
import { useFontScale, useTheme } from '@/theme';

export type PageProps = {
  title: string;
  /** Focus goes to the title when the person arrives. Off when it belongs in a field. @default true */
  focusTitle?: boolean;
  backLabel: string;
  onBack: () => void;
  children: ReactNode;
  /** The filled button. */
  foot?: ReactNode;
  /** Why it did not go through, over the button. */
  error?: string | null;
};

/** Under this window height (a phone on its side, a keyboard that shrinks the page) the foot would cover it. */
const SHORT_WINDOW = 480;

/**
 * The frame of these screens: Back and the title scroll with the content, the filled button stays at
 * the foot, over the keyboard, under a hairline while there is more above it. At large text and in a
 * short window it would cover the page, so it stands at its end.
 */
export function Page({ title, focusTitle = true, backLabel, onBack, children, foot, error = null }: PageProps) {
  const { colors, layout, space, stroke } = useTheme();
  const { height } = useWindowDimensions();
  const inFlow = useFontScale() >= layout.largeText || height < SHORT_WINDOW;
  const frame = useFrameInsets();
  const titleFocus = useTitleFocus(title, focusTitle);
  const [below, setBelow] = useState(false);
  const room = useRef({ view: 0, content: 0, y: 0 });
  const measure = (part: Partial<typeof room.current>) => {
    Object.assign(room.current, part);
    const { view, content, y } = room.current;
    setBelow(content - view - y > space[4]);
  };
  const pinned = foot && !inFlow;
  const action = foot ? (
    <View
      style={[
        { gap: space[2] },
        pinned
          ? {
              marginHorizontal: -space[4],
              paddingHorizontal: space[4],
              paddingTop: space[3],
              borderTopWidth: stroke.hairline,
              borderTopColor: below ? colors.outline : 'transparent',
            }
          : { marginTop: space[8] },
      ]}
    >
      <StatusText tone="danger" align="center">
        {error}
      </StatusText>
      {foot}
    </View>
  ) : null;
  return (
    <Screen top={0} bottom={pinned ? 24 : 0} padX={16} keyboard>
      <ScrollView
        onLayout={(e) => measure({ view: e.nativeEvent.layout.height })}
        onContentSizeChange={(_, content) => measure({ content })}
        onScroll={(e) => measure({ y: e.nativeEvent.contentOffset.y })}
        scrollEventThrottle={32}
        // To the edges of the window, so nothing is cut in the middle of the paper.
        style={{ flex: 1, marginTop: -frame.top(0), marginHorizontal: -space[4] }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: frame.top(56), paddingHorizontal: space[4], paddingBottom: pinned ? space[6] : frame.bottom(24) }}
        keyboardShouldPersistTaps="handled"
        // Web: on-drag would take the focus away on every scroll (see Screen).
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader kind="back-title" title={title} titleVariant="screenTitle" backLabel={backLabel} onBack={onBack} titleFocus={titleFocus} />
        {children}
        {inFlow ? action : null}
      </ScrollView>
      {pinned ? action : null}
    </Screen>
  );
}
