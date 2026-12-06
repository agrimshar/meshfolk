import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Pressable, View, type ScrollViewInstance } from 'react-native';

import {
  Avatar,
  AvatarStack,
  Banner,
  Button,
  Card,
  EmptyState,
  icons,
  PersonRow,
  RequestCard,
  Screen,
  ScreenHeader,
  SectionLabel,
  SegmentedControl,
  TabScrollView,
  Text,
  TimedStatus,
} from '@/components';
import { useTourTarget } from '@/features/tour/targets';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { useInbox, type InboxModel, type Segment } from './hooks';
import { AnswerPopups } from './popups/AnswerPopups';
import { ErrorState, LoadingState } from './states';

/** The control's value before the first load picks a segment: neither is selected. */
type SegmentValue = Segment | 'none';

/**
 * Inbox tab (21 to 25, 28 to 32, 50, 56, 58, 64). Route: app/(tabs)/inbox/index.tsx.
 *
 * Fixed at the top: the serif title, the Chats / Requests segments (fixes F15), the offline
 * banner and the notice of a queued answer that failed. Under them the chosen segment
 * scrolls under the tab bar (.mf-scroll). The answer popups (Vouch, Pass, Ignore) and the
 * request popup of one of my own requests open over it.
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
  else if (m.segment === 'chats') body = <ChatsSegment chats={m.chats} />;
  // The first load decides the segment; if it fails there is no segment yet, so say so here.
  else if (m.requests.status === 'error') body = <ErrorState text={m.requests.error ?? ''} onRetry={m.requests.retry} />;
  else body = <LoadingState />;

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
      <AnswerPopups popup={m.popup} onClose={m.closePopup} />
    </Screen>
  );
}

function RequestsSegment({ requests: r }: { requests: InboxModel['requests'] }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  // When a compact row opens, the list goes back to the top, where the full card is.
  const list = useRef<ScrollViewInstance>(null);

  if (r.status === 'loading') return <LoadingState />;
  if (r.status === 'error') return <ErrorState text={r.error ?? ''} onRetry={r.retry} />;
  if (r.empty) {
    return (
      <View style={{ flex: 1 }}>
        <EmptyState scene="airplane" title={r.empty.title} body={r.empty.body} />
        {r.pastLink ? (
          // Not drawn (29 has no past requests): the link sits just above the tab bar.
          // Not EmptyState's `action`: that sits in the centred column and lifts the picture 36px.
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: theme.layout.tabBar.bottom + theme.layout.tabBar.height + theme.space[2],
            }}
          >
            <Button label={r.pastLink.label} variant="text" block onPress={r.pastLink.open} />
          </View>
        ) : null}
      </View>
    );
  }

  const needs = r.needsAnswer;
  // Fixes F27: no hourglass under rows (one scene per screen, in its empty state; the empty
  // Requests segment keeps the airplane of frame 29, design decision 22).
  const openRow = (id: string) => {
    r.openRow(id);
    list.current?.scrollTo({ y: 0, animated: !reduceMotion });
  };

  return (
    <TabScrollView ref={list}>
      {needs ? (
        <>
          <SectionLabel text={needs.label} spacing="list" />
          <RequestCard {...needs.cardProps} />
          {needs.noCandidates ? (
            <Text
              variant="bodySmall"
              color="onSurfaceVariant"
              style={{ marginTop: theme.space[3], marginHorizontal: theme.space[2] }}
            >
              {needs.noCandidates}
            </Text>
          ) : null}
          {needs.rows.length > 0 ? (
            <Card padding="rows" style={{ marginTop: theme.space[2] }}>
              {needs.rows.map((row, index) => (
                <PersonRow
                  key={row.id}
                  first={index === 0}
                  leading={<Avatar face={row.face} />}
                  title={row.title}
                  subtitle={row.subtitle}
                  trailing="chevron"
                  accessibilityLabel={row.accessibilityLabel}
                  onPress={() => openRow(row.id)}
                />
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
      {r.mine ? (
        <>
          <SectionLabel text={r.mine.label} spacing="list" />
          <Card padding="rows">
            {r.mine.rows.map((row, index) => (
              <PersonRow
                key={row.id}
                first={index === 0}
                leading={<Avatar face={row.face} />}
                title={row.title}
                subtitle={row.subtitle}
                subtitleLines={2}
                trailing={<TimedStatus status={row.status} time={row.time} />}
                stackOnNarrow
                accessibilityLabel={row.accessibilityLabel}
                onPress={() => r.openMine(row)}
              />
            ))}
          </Card>
        </>
      ) : null}
      {r.pastLink ? (
        <Button
          label={r.pastLink.label}
          variant="text"
          block
          onPress={r.pastLink.open}
          style={{ marginTop: theme.space[1] }}
        />
      ) : null}
    </TabScrollView>
  );
}

function ChatsSegment({ chats: c }: { chats: InboxModel['chats'] }) {
  if (c.status === 'loading') return <LoadingState />;
  if (c.status === 'error') return <ErrorState text={c.error ?? ''} onRetry={c.retry} />;
  if (c.empty) return <EmptyState scene="coffee" title={c.empty.title} body={c.empty.body} />;
  return (
    <TabScrollView>
      <Card padding="rows" style={{ marginTop: CHATS_TOP }}>
        {c.rows.map((row, index) => (
          <PersonRow
            key={row.id}
            first={index === 0}
            leading={row.faces.length === 1 ? <Avatar face={row.faces[0]} /> : <AvatarStack faces={row.faces} />}
            title={row.title}
            subtitle={row.subtitle}
            trailing="chevron"
            accessibilityLabel={row.accessibilityLabel}
            onPress={() => c.open(row)}
          />
        ))}
      </Card>
    </TabScrollView>
  );
}

/** 31-InboxChats: the chats card sits 20px under the segments (no 20px space token). */
const CHATS_TOP = 20;
