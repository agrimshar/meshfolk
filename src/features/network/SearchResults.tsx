import { useState } from 'react';
import { Keyboard, View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  EmptyState,
  IconCaption,
  icons,
  PersonRow,
  ScreenState,
  SectionLabel,
  Skeleton,
  SkeletonCard,
  StatusText,
  TabScrollView,
  useFrameInsets,
} from '@/components';
import { useTheme } from '@/theme';

import type { AskTarget, DirectRowVM, NetworkSearchModel } from './hooks';
import { MatchedChips } from './MatchedChips';
import { ThroughRow } from './ThroughRow';

/** This many of my own people stand over the ways through them, whatever was found, so nothing below moves. */
const FIRST_DIRECT = 3;

/**
 * What a search found, in place of the map. "Already connected", my own people as plain rows on the
 * paper; then the matched tags over one card, "Through your connections", with how many people each
 * of mine knows who can help, and the way to ask. My people stand there from the first letter on,
 * and what comes later comes under them: "Message" never moves from under a finger. Nobody: two ways
 * on, never the end. Only what the hook gives is drawn; a person I have not met is a number.
 */
export function SearchResults({
  search,
  onAsk,
  onAsked,
}: {
  search: NetworkSearchModel;
  onAsk: (target: AskTarget) => void;
  onAsked: (requestId: string) => void;
}) {
  const { layout, space } = useTheme();
  const frame = useFrameInsets();
  const { through, direct, rest, copy } = search;

  const chips =
    search.chips.length > 0 || search.refining ? (
      <MatchedChips chips={search.chips} refining={search.refining} refiningLabel={copy.refining} />
    ) : null;

  if (search.status === 'error') {
    return (
      <>
        {chips}
        <ScreenState state="error" message={search.error} onRetry={search.retry} />
      </>
    );
  }
  if (search.status === 'offline') return <ScreenState state="offline" />;

  const none = search.noResults;
  if (none) {
    const asked = none.askAnyone ? { label: copy.noMatch.askAnyone, onPress: none.askAnyone } : undefined;
    const kept = none.keep
      ? { label: copy.noMatch.keep, onPress: none.keep }
      : { label: copy.noMatch.see, onPress: none.openKept };
    return (
      <>
        {chips}
        <EmptyState
          scene="binoculars"
          title={none.title}
          body={none.body}
          primaryAction={asked ?? kept}
          quietAction={asked ? kept : undefined}
          bottomPadding={frame.bottom(layout.tabBar.bottom + layout.tabBar.height)}
        />
      </>
    );
  }

  return (
    <TabScrollView keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
      {direct.length > 0 ? <MyPeople search={search} /> : null}
      {chips}
      {through.length > 0 ? (
        <>
          <Card padding="search" style={{ marginTop: space[5] }}>
            <SectionLabel text={copy.throughLabel} spacing="cardFirst" />
            {through.map((row, index) => (
              <ThroughRow key={row.key} row={row} first={index === 0} onAsk={onAsk} onAsked={onAsked} />
            ))}
          </Card>
          <IconCaption icon={icons.private} text={copy.privacyCaption} />
        </>
      ) : null}
      {rest?.state === 'loading' || (direct.length === 0 && through.length === 0) ? (
        // The first answer is on its way (or AI is still refining an empty one).
        <Skeleton label="Loading" style={{ marginTop: space[5] }}>
          <SkeletonCard />
        </Skeleton>
      ) : null}
      {rest && rest.state !== 'loading' ? (
        <StatusText style={{ marginTop: space[4], marginHorizontal: space[2] }}>{rest.line}</StatusText>
      ) : null}
      {rest?.state === 'error' ? <Button label="Try again" variant="text" size="sm" onPress={search.retry} style={{ alignSelf: 'flex-start', marginLeft: -space[2] }} /> : null}
    </TabScrollView>
  );
}

function MyPeople({ search }: { search: NetworkSearchModel }) {
  const { space } = useTheme();
  const { direct, copy } = search;
  const [all, setAll] = useState(false);
  // One more is not worth a button.
  const cut = !all && direct.length > FIRST_DIRECT + 1;
  const rows = cut ? direct.slice(0, FIRST_DIRECT) : direct;
  return (
    <>
      <SectionLabel text={copy.directLabel} spacing="list" />
      <View style={{ marginHorizontal: space[2], marginTop: -space[3] }}>
        {rows.map((row, index) => (
          <DirectRow key={row.id} row={row} first={index === 0} search={search} />
        ))}
        {cut ? (
          <Button
            label={`Show ${direct.length - rows.length} more`}
            variant="text"
            size="sm"
            onPress={() => setAll(true)}
            style={{ marginLeft: -space[4] }}
          />
        ) : null}
        <StatusText tone="danger" style={{ marginTop: space[1] }}>
          {search.messageError}
        </StatusText>
      </View>
    </>
  );
}

/** One of my own: why they are here under the name, and "Message". The face and the name open their page. */
function DirectRow({ row, first, search }: { row: DirectRowVM; first: boolean; search: NetworkSearchModel }) {
  return (
    <PersonRow
      first={first}
      leading={<Avatar face={row.face} weakTie={row.weakTie} />}
      title={row.firstName}
      subtitle={row.subtitle}
      // "Introduced by Sam" wraps on a narrow phone rather than end in "…".
      subtitleLines={row.weakTie ? 2 : row.lines}
      accessibilityLabel={row.accessibilityLabel}
      onPressMain={() => {
        Keyboard.dismiss();
        search.openPerson(row.href);
      }}
      trailing={
        <Button
          label={row.messageLabel}
          size="sm"
          variant="outline"
          loading={search.messagePendingId === row.id}
          accessibilityLabel={`${row.messageLabel} ${row.firstName}`}
          onPress={() => {
            Keyboard.dismiss();
            search.message(row.id);
          }}
        />
      }
    />
  );
}
