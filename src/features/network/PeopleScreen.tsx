import { Platform, SectionList, View, type ViewStyle } from 'react-native';

import { Avatar, EmptyState, PersonRow, Screen, ScreenHeader, ScreenState, SearchBar, SectionLabel, SegmentedControl, StatusText } from '@/components';
import { IntroductionsEntry } from '@/features/introduce/IntroductionsEntry';
import { useFontScale, useTheme } from '@/theme';

import { sortSegments } from './people';
import { usePeople, type PeopleModel } from './usePeople';

/**
 * Everyone in my network (08-People). Route: app/(tabs)/network/people.tsx, under the tab bar.
 *
 * A search over names, tags and my own notes, then plain rows on the paper: the people I met under
 * the month I met them, then the contacts I was introduced to (dashed ring). My note stands under
 * the name, else their tags. Over them the way to the introductions I made. With enough people to scroll, the list can also go from A to Z. The
 * order control scrolls away with the list, so a small phone keeps its room for people.
 */
export function PeopleScreen() {
  const theme = useTheme();
  const m = usePeople();
  const largeText = useFontScale() >= theme.layout.largeText;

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
              placeholder={largeText ? m.copy.placeholderShort : m.copy.placeholder}
              accessibilityLabel={m.copy.searchLabel}
              onClear={() => m.setQuery('')}
            />
          </View>
          {m.status === 'loading' ? <ScreenState state="loading" /> : null}
          {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} /> : null}
          {m.status === 'ready' ? <People m={m} /> : null}
        </>
      )}
    </Screen>
  );
}

/** A SectionList, not TabScrollView: a network can hold hundreds of people. */
function People({ m }: { m: PeopleModel }) {
  const { layout, space } = useTheme();
  return (
    <>
      <StatusText spokenOnly>{m.found}</StatusText>
      <SectionList
        sections={m.sections}
        keyExtractor={(row) => row.id}
        ListHeaderComponent={
          <>
            {m.sort ? (
              <View style={{ marginHorizontal: -space[2], marginBottom: space[2] }}>
                <SegmentedControl kind="choice" accessibilityLabel={m.copy.sortLabel} segments={sortSegments} value={m.sort.value} onChange={m.sort.set} />
              </View>
            ) : null}
            {m.query.trim() ? null : <IntroductionsEntry />}
          </>
        }
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={{ marginHorizontal: -space[2], marginTop: section === m.sections[0] ? -space[4] : -space[2], marginBottom: -space[2] }}>
              <SectionLabel text={section.title} spacing="list" />
            </View>
          ) : null
        }
        renderItem={({ item, index }) => (
          <PersonRow
            first={index === 0}
            leading={<Avatar face={item.face} weakTie={item.weakTie} />}
            title={item.firstName}
            subtitle={item.subtitle}
            subtitleLines={item.lines}
            accessibilityLabel={item.accessibilityLabel}
            trailing="chevron"
            onPress={() => m.open(item)}
          />
        )}
        ListEmptyComponent={
          <StatusText variant="body" style={{ paddingVertical: space[3] }}>
            {m.noMatch}
          </StatusText>
        }
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        style={[
          { flex: 1, minHeight: 0, marginHorizontal: -space[4], marginTop: space[1] },
          Platform.OS === 'web' ? fadeMask(layout.listFadeMask) : null,
        ]}
        // The first 12px are the web's fade: nothing rests under it.
        contentContainerStyle={{ paddingTop: space[3], paddingHorizontal: space[6], paddingBottom: layout.tabBarClearance }}
      />
    </>
  );
}

/** Web only: react-native-web passes mask-image through to CSS (as TabScrollView does). */
function fadeMask(mask: string): ViewStyle {
  return { maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle;
}
