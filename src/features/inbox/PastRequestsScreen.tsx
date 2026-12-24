import { useMemo } from 'react';
import { SectionList, View } from 'react-native';

import { CardGround, EmptyState, Screen, ScreenHeader, ScreenState, SectionLabel, Text, usePopupSwitch, useTabListEdges } from '@/components';
import { useTheme } from '@/theme';

import { RequestPopup } from './popups/RequestPopup';
import { RequestRow } from './RequestRow';
import { usePastRequests, type PastRequestsModel } from './usePastRequests';

/**
 * Past requests. Route: app/(tabs)/inbox/past-requests.tsx, under the tab bar. Everything that is
 * over, by month, the newest first: a face, who with whom, the ask, how it ended and when it was asked.
 * A yes opens its chat, one of my own asks its popup, and those rows have a chevron; nothing here can
 * be answered.
 */
export function PastRequestsScreen() {
  const theme = useTheme();
  const m = usePastRequests();
  const popup = usePopupSwitch(m.popup);
  return (
    <Screen top={56} padX={16}>
      <ScreenHeader kind="back-title" title={m.copy.title} titleVariant="screenTitle" backLabel={m.copy.back} onBack={m.back} />
      {m.status === 'loading' ? <ScreenState state="loading" shape="card" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} /> : null}
      {m.status === 'empty' ? <EmptyState scene="airplane" title={m.copy.empty.title} body={m.copy.empty.body} /> : null}
      {m.status === 'ready' ? (
        <>
          <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: theme.space[3], marginHorizontal: theme.space[2] }}>
            {m.copy.caption}
          </Text>
          <Months m={m} />
        </>
      ) : null}
      {popup.mounted ? (
        <RequestPopup key={popup.mounted} visible={popup.visible} requestId={popup.mounted} onClose={m.closePopup} />
      ) : null}
    </Screen>
  );
}

/**
 * A SectionList, not TabScrollView: up to 200 rows are over. One card per month, as drawn, each row
 * painting its own piece of it, so only what is on the screen is drawn.
 */
function Months({ m }: { m: PastRequestsModel }) {
  const { colors, radius, space } = useTheme();
  const edges = useTabListEdges();
  const sections = useMemo(() => m.sections.map(({ rows, ...month }) => ({ ...month, data: rows })), [m.sections]);
  return (
    <SectionList
      sections={sections}
      keyExtractor={(row) => row.id}
      renderSectionHeader={({ section }) => <SectionLabel text={section.label} spacing="list" />}
      renderItem={({ item, index, section }) => (
        <CardGround>
          <View
            style={[
              { backgroundColor: colors.surfaceContainer, paddingHorizontal: space[6] },
              index === 0 ? { paddingTop: space[1], borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg } : null,
              index === section.data.length - 1
                ? { paddingBottom: space[1], borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg }
                : null,
            ]}
          >
            <RequestRow
              face={item.face}
              title={item.title}
              ask={item.ask}
              line={item.line}
              accessibilityLabel={item.accessibilityLabel}
              first={index === 0}
              onOpen={m.opener(item)}
            />
          </View>
        </CardGround>
      )}
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      initialNumToRender={8}
      windowSize={9}
      style={[{ flex: 1, minHeight: 0, marginHorizontal: -space[4] }, edges.ends]}
      contentContainerStyle={{ paddingHorizontal: space[4], paddingBottom: edges.paddingBottom }}
    />
  );
}
