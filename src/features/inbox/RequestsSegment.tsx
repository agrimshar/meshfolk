import { useRef, useState } from 'react';
import { View, type ScrollViewInstance } from 'react-native';

import {
  Card,
  EmptyState,
  Icon,
  icons,
  RequestCard,
  ScreenState,
  SectionLabel,
  TabScrollView,
  Text,
  Touchable,
  useTitleFocus,
} from '@/components';
import { OffersToAnswer, OffersUnderway } from '@/features/introduce/InboxIntroductions';
import { useOffersUnderway } from '@/features/introduce/useOffers';
import { useTourTarget } from '@/features/tour/targets';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { AskedRow } from './AskedRow';
import type { InboxModel } from './hooks';
import { IntroducedRow } from './IntroducedRow';
import { inboxCopy } from './model';
import { RequestRow } from './RequestRow';

/**
 * The Requests segment of Inbox: what needs my answer (one whole card, the rest as rows that open
 * into it), what I asked, whom I introduced (for an ask, or two people on my own), and the way to
 * what is over.
 */
export function RequestsSegment({ requests: r }: { requests: InboxModel['requests'] }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  // When a row opens, the list goes back to the top, where the whole card is.
  const list = useRef<ScrollViewInstance>(null);
  const cardRef = useTourTarget('inboxRequest');
  // The row that opened is gone: the focus goes on to the title of its card.
  const [openedId, setOpenedId] = useState<string | null>(null);
  const titleFocus = useTitleFocus(openedId ?? undefined, openedId !== null && openedId === r.needsAnswer?.card.id);
  const { made } = useOffersUnderway();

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
    setOpenedId(id);
    r.openRow(id);
    list.current?.scrollTo({ y: 0, animated: !reduceMotion });
  };
  const { needsAnswer: needs, asked, past } = r;
  const introduced = r.introduced?.rows ?? [];

  return (
    <TabScrollView ref={list}>
      {needs ? (
        <>
          <SectionLabel text={needs.label} spacing="list" />
          <View ref={cardRef} collapsable={false}>
            <RequestCard key={needs.card.id} {...needs.card} titleFocus={titleFocus} />
          </View>
          {needs.rows.length > 0 ? (
            <Card padding="rows" style={{ marginTop: theme.space[2] }}>
              {needs.rows.map((row, index) => (
                <RequestRow
                  key={row.id}
                  face={row.face}
                  title={row.title}
                  ask={null}
                  line={row.line}
                  accessibilityLabel={row.accessibilityLabel}
                  first={index === 0}
                  onOpen={() => openRow(row.id)}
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
      <OffersUnderway />
      {introduced.length + made.length > 0 ? (
        <>
          <SectionLabel text={inboxCopy.introduced} spacing="list" />
          <Card padding="rows">
            {introduced.map((row, index) => (
              <IntroducedRow key={row.id} row={row} first={index === 0} onAdd={() => r.addSomeone(row.id)} />
            ))}
            {made.map((row, index) => (
              <RequestRow
                key={row.id}
                face={row.faces}
                title={row.title}
                ask={null}
                line={row.line}
                accessibilityLabel={row.accessibilityLabel}
                first={index + introduced.length === 0}
              />
            ))}
          </Card>
        </>
      ) : null}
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
