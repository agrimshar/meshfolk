import { memo } from 'react';
import { SectionList, useWindowDimensions, View } from 'react-native';

import { Avatar, dragDismiss, EmptyState, PersonRow, Screen, ScreenHeader, ScreenState, SearchBar, SectionLabel, SegmentedControl, StatusText, useTabListEdges } from '@/components';
import { IntroductionsEntry } from '@/features/introduce/IntroductionsEntry';
import { useFontScale, useTheme } from '@/theme';

import { longList } from './longList';
import { sortSegments, type PeopleSort, type PersonRowVM } from './people';
import { setPeopleSort, usePeople, type PeopleModel } from './usePeople';

/**
 * Everyone in my network (08-People). Route: app/(tabs)/network/people.tsx, under the tab bar.
 *
 * A search over names, tags, my own notes and the sentences this phone has read, then plain rows on
 * the paper: the people I met under the month I met them, then the contacts I was introduced to
 * (dashed ring). Under the name one line of what they can help with, then a lock and my own line about
 * them. Over them the way to the introductions I made. With enough people to scroll, the list can also
 * go from A to Z. The order control scrolls away with the list, so a small phone keeps its room for
 * people.
 */
export function PeopleScreen() {
  const theme = useTheme();
  const m = usePeople();
  const { width } = useWindowDimensions();
  const scale = useFontScale();
  const tight = width < theme.layout.compactWidth || scale >= theme.layout.largeText;

  return (
    <Screen top={56} padX={16}>
      <ScreenHeader kind="back-title" title={m.copy.title} titleVariant="title" backLabel={m.copy.back} onBack={m.back} />
      {m.status === 'empty' ? (
        <EmptyState
          scene="alone"
          title={m.copy.empty.title}
          body={m.copy.empty.body}
          primaryAction={{ label: m.copy.showCode, onPress: m.showCode }}
        />
      ) : (
        <>
          <View style={{ marginTop: theme.space[4] }}>
            <SearchBar
              value={m.query}
              onChangeText={m.setQuery}
              placeholder={tight ? m.copy.placeholderShort : m.copy.placeholder}
              accessibilityLabel={m.copy.searchLabel}
              onClear={() => m.setQuery('')}
            />
          </View>
          {m.status === 'loading' ? <ScreenState state="loading" /> : null}
          {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} /> : null}
          {m.status === 'ready' ? (
            <>
              <StatusText spokenOnly>{m.found}</StatusText>
              <People sections={m.sections} sort={m.sort} searching={m.searching} noMatch={m.noMatch} copy={m.copy} open={m.open} />
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/**
 * A SectionList, not TabScrollView: a network can hold hundreds of people. While I type it stays as it
 * is (memo), so a letter never waits for the rows of the one before.
 */
const People = memo(function People({ sections, sort, searching, noMatch, copy, open }: Pick<PeopleModel, 'sections' | 'searching' | 'noMatch' | 'copy' | 'open'> & { sort: PeopleSort | null }) {
  const { space } = useTheme();
  const edges = useTabListEdges();
  return (
    <SectionList
      sections={sections}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={
        <>
          {sort ? (
            <View style={{ marginHorizontal: -space[2], marginBottom: space[2] }}>
              <SegmentedControl kind="choice" accessibilityLabel={copy.sortLabel} segments={sortSegments} value={sort} onChange={setPeopleSort} />
            </View>
          ) : null}
          {searching ? null : <IntroductionsEntry />}
        </>
      }
      renderSectionHeader={({ section }) =>
        section.title ? (
          <View style={{ marginHorizontal: -space[2], marginTop: section === sections[0] ? -space[4] : -space[2], marginBottom: -space[2] }}>
            <SectionLabel text={section.title} spacing="list" />
          </View>
        ) : null
      }
      renderItem={({ item, index }) => <Row row={item} first={index === 0} open={open} />}
      ListEmptyComponent={
        <StatusText variant="body" style={{ paddingVertical: space[3] }}>
          {noMatch}
        </StatusText>
      }
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={dragDismiss}
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
      {...longList}
      style={[
        { flex: 1, minHeight: 0, marginHorizontal: -space[4], marginTop: space[1] },
        edges.ends,
      ]}
      // The first 12px are the web's fade: nothing rests under it.
      contentContainerStyle={{ paddingTop: space[3], paddingHorizontal: space[6], paddingBottom: edges.paddingBottom }}
    />
  );
});

const Row = memo(function Row({ row, first, open }: { row: PersonRowVM; first: boolean; open: (href: string) => void }) {
  return (
    <PersonRow
      first={first}
      leading={<Avatar face={row.face} weakTie={row.weakTie} />}
      title={row.firstName}
      subtitle={row.subtitle}
      subtitleLines={2}
      aside={row.aside ?? undefined}
      accessibilityLabel={row.accessibilityLabel}
      trailing="chevron"
      onPress={() => open(row.href)}
    />
  );
});
