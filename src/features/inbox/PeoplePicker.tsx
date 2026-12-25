import { memo, useDeferredValue, type ReactElement } from 'react';
import { SectionList, useWindowDimensions, View } from 'react-native';

import { Avatar, dragDismiss, Icon, icons, SearchBar, SectionLabel, StatusText, Text, Touchable, useFrameInsets, useLineHeight } from '@/components';
import { longList } from '@/features/network/longList';
import { useFontScale, useTheme } from '@/theme';

export type PickablePerson = {
  id: string;
  firstName: string;
  face: number;
  /** Their tags, or why they fit. */
  line: string;
  /** My private line. */
  note: string | null;
  /** Why they cannot be picked now, or null. */
  held: string | null;
  accessibilityLabel: string;
};

export type PeoplePickerProps = {
  /** What stands between the title and the field: whose words these are, or what picking means. */
  lead: ReactElement | null;
  sections: { key: string; title: string | null; rows: PickablePerson[] }[];
  query: string;
  setQuery: (value: string) => void;
  placeholder: string;
  /** At large text and on a narrow phone, where the long one would be cut. */
  placeholderShort?: string;
  searchLabel: string;
  /** The search found nobody. */
  noMatch: string | null;
  /** Said to a screen reader while searching: "3 people". */
  found: string | null;
  /** Under the list: "Only you see your private lines.", and what comes next. */
  footer: ReactElement | null;
  onPick: (id: string) => void;
  /** Room for what is pinned over the foot. @default 0 */
  clearance?: number;
};

/**
 * A search over people I have met, and the people: a face, a name, their tags (two lines, one beside
 * a private line), and my own private line with a small lock. One tap picks. Picking someone to
 * introduce and asking someone else are the same list. A SectionList: a network can hold hundreds of
 * people. The field takes the next letter at once; the list follows when it can.
 *
 * The lead and the field stand over the list. At large text they scroll with it: on a small phone they
 * would leave it no room at all.
 */
export function PeoplePicker({
  lead,
  sections,
  query,
  setQuery,
  placeholder,
  placeholderShort = placeholder,
  searchLabel,
  noMatch,
  found,
  footer,
  onPick,
  clearance = 0,
}: PeoplePickerProps) {
  const { layout, space } = useTheme();
  const { width } = useWindowDimensions();
  const scale = useFontScale();
  const large = scale >= layout.largeText;
  const tight = width < layout.compactWidth || large;
  const insets = useFrameInsets();
  const shown = useDeferredValue(sections);
  const head = (
    <>
      {lead}
      <View style={{ marginTop: space[4] }}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={tight ? placeholderShort : placeholder}
          accessibilityLabel={searchLabel}
          onClear={() => setQuery('')}
        />
      </View>
    </>
  );
  return (
    <>
      {large ? null : head}
      <StatusText spokenOnly>{found}</StatusText>
      <SectionList
        sections={shown.map(({ rows, ...section }) => ({ ...section, data: rows }))}
        keyExtractor={(row) => row.id}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={{ marginHorizontal: -space[2], marginTop: section.key === shown[0]?.key ? -space[4] : 0, marginBottom: -space[2] }}>
              <SectionLabel text={section.title} spacing="list" />
            </View>
          ) : null
        }
        renderItem={({ item, index }) => <Person person={item} first={index === 0} onPick={onPick} />}
        ListHeaderComponent={large ? <View style={{ marginHorizontal: -space[2], marginBottom: space[4] }}>{head}</View> : undefined}
        ListEmptyComponent={
          <StatusText variant="body" style={{ paddingVertical: space[3] }}>
            {noMatch}
          </StatusText>
        }
        ListFooterComponent={footer ?? undefined}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={dragDismiss}
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        {...longList}
        style={{ flex: 1, minHeight: 0, marginHorizontal: -space[4], marginTop: large ? 0 : space[4] }}
        contentContainerStyle={{ paddingHorizontal: space[6], paddingBottom: insets.bottom(space[6]) + clearance }}
      />
    </>
  );
}

const Person = memo(function Person({ person, first, onPick }: { person: PickablePerson; first: boolean; onPick: (id: string) => void }) {
  const theme = useTheme();
  const { space, colors } = theme;
  const noteLine = useLineHeight('bodySmall');
  const large = useFontScale() >= theme.layout.largeText;
  return (
    <Touchable
      feedback="row"
      accessibilityLabel={person.accessibilityLabel}
      disabled={person.held !== null}
      dimWhenDisabled={false}
      onPress={() => onPick(person.id)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[3],
        minHeight: space[14],
        paddingVertical: space[3],
        borderTopWidth: first ? 0 : theme.stroke.hairline,
        borderTopColor: colors.outline,
      }}
    >
      <View style={{ opacity: person.held ? theme.state.disabled : 1 }}>
        <Avatar face={person.face} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong">{person.firstName}</Text>
        {person.line ? (
          <Text variant="bodySmall" color="onSurfaceVariant" numberOfLines={person.note && !large ? 1 : 2}>
            {person.line}
          </Text>
        ) : null}
        {person.note ? (
          <View style={{ flexDirection: 'row', gap: space[1.5] }}>
            <View style={{ height: noteLine, justifyContent: 'center' }}>
              <Icon icon={icons.private} size="sm" color="onSurfaceVariant" />
            </View>
            <Text variant="bodySmall" numberOfLines={large ? 4 : 2} style={{ flexShrink: 1 }}>
              {person.note}
            </Text>
          </View>
        ) : null}
        {person.held ? <Text variant="label">{person.held}</Text> : null}
      </View>
      {person.held ? null : <Icon icon={icons.rowChevron} color="onSurfaceVariant" />}
    </Touchable>
  );
});
