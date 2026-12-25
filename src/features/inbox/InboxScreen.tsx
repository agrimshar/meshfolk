import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, icons, Screen, ScreenHeader, ScreenState, SegmentedControl } from '@/components';
import { useTourTarget } from '@/features/tour/targets';
import { useTheme } from '@/theme';

import { ChatsSegment } from './ChatsSegment';
import { useInbox, type Segment } from './hooks';
import { AnswerPopups } from './popups/AnswerPopups';
import { RequestsSegment } from './RequestsSegment';

/** The control's value before the first load picks a segment: neither is selected. */
type SegmentValue = Segment | 'none';

/**
 * Inbox tab (21 to 25, 28 to 32, 50, 56, 58, 64). Route: app/(tabs)/inbox/index.tsx.
 *
 * Fixed at the top: the serif title, the Chats / Requests segments (fixes F15), the offline
 * banner and the notice of a queued answer that failed. Under them the chosen segment
 * scrolls under the tab bar (.mf-scroll). The small answers (I can help, Pass, Not now), a card's menu
 * and one of my own asks open over it as popups; picking whom to introduce is a screen (PickScreen).
 */
export function InboxScreen() {
  const theme = useTheme();
  const m = useInbox();
  // The guided tour (F17) points at the segments.
  const segmentsRef = useTourTarget('inboxSegments');

  // The notice stays until it is tapped or the person leaves Inbox having seen it.
  const dismissNotice = useRef(m.dismissNotice);
  useEffect(() => {
    dismissNotice.current = m.dismissNotice;
  });
  useFocusEffect(useCallback(() => () => dismissNotice.current(), []));

  let body: ReactNode = null;
  if (m.segment === 'requests') body = <RequestsSegment requests={m.requests} />;
  else if (m.segment === 'chats') body = <ChatsSegment />;
  // The first load decides the segment; if it fails there is no segment yet, so say so here.
  else if (m.requests.status === 'error') body = <ScreenState state="error" message={m.requests.error} onRetry={m.requests.retry} />;
  else body = <ScreenState state="loading" shape="card" />;

  return (
    <Screen top={56} padX={16}>
      <ScreenHeader kind="title" title={m.title} />
      <View ref={segmentsRef} collapsable={false} testID="tour-inbox-segments" style={{ marginTop: theme.space[4] }}>
        <SegmentedControl<SegmentValue>
          segments={m.segments}
          value={m.segment ?? 'none'}
          onChange={(key) => {
            if (key !== 'none') m.setSegment(key);
          }}
          accessibilityLabel={m.segmentsLabel}
        />
      </View>
      {m.offline ? (
        <View style={{ marginTop: theme.space[4] }}>
          <Banner icon={icons.offline} text={m.offline} />
        </View>
      ) : null}
      {m.notice ? (
        <Pressable
          onPress={m.dismissNotice}
          accessibilityRole="button"
          accessibilityLabel={m.notice}
          style={{ marginTop: m.offline ? theme.space[2] : theme.space[4] }}
        >
          <Banner icon={icons.notSent} text={m.notice} />
        </Pressable>
      ) : null}
      {body}
      <AnswerPopups popup={m.popup} onOpen={m.openPopup} onClose={m.closePopup} />
    </Screen>
  );
}
