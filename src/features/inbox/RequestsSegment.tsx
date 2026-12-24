import { useRef } from 'react';
import { View, type ScrollViewInstance } from 'react-native';

import {
  Avatar,
  Card,
  EmptyState,
  Icon,
  icons,
  PersonRow,
  RequestCard,
  ScreenState,
  SectionLabel,
  TabScrollView,
  Text,
  Touchable,
} from '@/components';
import { OffersToAnswer, OffersUnderway } from '@/features/introduce/InboxIntroductions';
import { useTourTarget } from '@/features/tour/targets';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { AskedRow } from './AskedRow';
import type { InboxModel } from './hooks';
import { IntroducedRow } from './IntroducedRow';

/**
 * The Requests segment of Inbox: what needs my answer (one whole card, the rest as rows that open
 * into it), what I asked, whom I introduced, and the way to what is over.
 */
export function RequestsSegment({ requests: r }: { requests: InboxModel['requests'] }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  // When a row opens, the list goes back to the top, where the whole card is.
  const list = useRef<ScrollViewInstance>(null);
  const cardRef = useTourTarget('inboxRequest');

  if (r.status === 'loading') return <ScreenState state="loading" shape="card" />;
  if (r.status === 'error') return <ScreenState state="error" message={r.error} onRetry={r.retry} />;
  if (r.empty) {
    return (
      <EmptyState
        scene="airplane"
        title={r.empty.title}
        body={r.empty.body}
        primaryAction={r.empty.action}
        quietAction={r.past ? { label: r.past.label, onPress: r.past.open } : undefined}
      />
    );
  }

  const openRow = (id: string) => {
    r.openRow(id);
    list.current?.scrollTo({ y: 0, animated: !reduceMotion });
  };
  const { needsAnswer: needs, asked, introduced, past } = r;

  return (
    <TabScrollView ref={list}>
      {needs ? (
        <>
          <SectionLabel text={needs.label} spacing="list" />
          <View ref={cardRef} collapsable={false}>
            <RequestCard key={needs.card.id} {...needs.card} />
          </View>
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
      <OffersToAnswer after={needs !== null} scrollTo={(y) => list.current?.scrollTo({ y, animated: !reduceMotion })} />
      {asked ? (
        <>
          <SectionLabel text={asked.label} spacing="list" />
          <Card padding="rows">
            {asked.rows.map((row, index) => (
              <AskedRow
                key={row.id}
                row={row}
                first={index === 0}
                onOpen={() => r.openAsked(row)}
                onAskElse={() => r.askElse(row.id)}
                onKeepLooking={r.keepLooking && (() => r.keepLooking?.(row.id))}
              />
            ))}
          </Card>
        </>
      ) : null}
      {introduced ? (
        <>
          <SectionLabel text={introduced.label} spacing="list" />
          <Card padding="rows">
            {introduced.rows.map((row, index) => (
              <IntroducedRow key={row.id} row={row} first={index === 0} onAdd={() => r.addSomeone(row.id)} />
            ))}
          </Card>
        </>
      ) : null}
      <OffersUnderway />
      {past ? (
        // A Card like the others, so its words and its chevron stand under theirs.
        <Card padding="rows" style={{ marginTop: theme.space[6] }}>
          <Touchable
            feedback="row"
            onPress={past.open}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], minHeight: theme.space[12] }}
          >
            <Text variant="body" style={{ flex: 1 }}>
              {past.label}
            </Text>
            <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
          </Touchable>
        </Card>
      ) : null}
    </TabScrollView>
  );
}
