import { FlatList, Platform, View, type ViewStyle } from 'react-native';

import { Avatar, EmptyState, PersonRow, Screen, ScreenHeader, SearchBar, Text } from '@/components';
import { useTheme } from '@/theme';

import { usePeople, type PersonRowVM } from './hooks';
import { ErrorState, LoadingState } from './states';

/**
 * All people (08-People). Route: app/(tabs)/network/people.tsx. The tab bar stays.
 *
 * Back to Network, the serif "People", the name filter, then everyone I met (closest
 * first) and the people I was introduced to (dashed ring, "Introduced by Sam"): plain rows
 * on the ground that scroll under the tab bar (.mf-people-list). A row opens the person.
 *
 * The list is a FlatList, not TabScrollView: a network can hold hundreds of people
 * (TabScrollView's note). Same margins, padding and web fade as .mf-people-list.
 */
export function PeopleScreen() {
  const theme = useTheme();
  const m = usePeople();

  let body;
  if (m.status === 'loading') body = <LoadingState />;
  else if (m.status === 'error') body = <ErrorState text={m.error ?? ''} onRetry={m.retry} />;
  else if (m.empty) body = <EmptyState scene="alone" title={m.copy.empty.title} body={m.copy.empty.body} />;
  else {
    body = (
      <FlatList
        data={m.rows}
        keyExtractor={(row) => row.id}
        renderItem={({ item, index }) => <Row row={item} first={index === 0} onPress={() => m.open(item)} />}
        ListEmptyComponent={
          m.noMatch ? (
            <Text variant="body" color="onSurfaceVariant" accessibilityRole="alert" style={{ paddingVertical: theme.space[3] }}>
              {m.noMatch}
            </Text>
          ) : undefined
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        style={[
          { flex: 1, minHeight: 0, marginHorizontal: -theme.space[4], marginTop: theme.space[4] },
          Platform.OS === 'web' ? fadeMask(theme.layout.listFadeMask) : null,
        ]}
        contentContainerStyle={{ paddingHorizontal: theme.space[6], paddingBottom: theme.layout.tabBarClearance }}
      />
    );
  }

  return (
    <Screen top={56} padX={16}>
      <ScreenHeader kind="back-title" title={m.copy.peopleTitle} titleVariant="title" backLabel={m.copy.peopleBack} onBack={m.back} />
      <View style={{ marginTop: theme.space[4] }}>
        <SearchBar
          value={m.query}
          onChangeText={m.setQuery}
          placeholder={m.copy.findPlaceholder}
          accessibilityLabel={m.copy.findLabel}
          onClear={() => m.setQuery('')}
        />
      </View>
      {body}
    </Screen>
  );
}

function Row({ row, first, onPress }: { row: PersonRowVM; first: boolean; onPress: () => void }) {
  return (
    <PersonRow
      first={first}
      leading={<Avatar face={row.face} weakTie={row.weakTie} />}
      title={row.firstName}
      subtitle={row.subtitle}
      accessibilityLabel={row.accessibilityLabel}
      trailing="chevron"
      onPress={onPress}
    />
  );
}

/** Web only: react-native-web passes mask-image through to CSS (as TabScrollView does). */
function fadeMask(mask: string): ViewStyle {
  return { maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle;
}
