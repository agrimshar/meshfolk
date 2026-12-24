import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

import { Avatar, Button, Card, EmptyState, PersonRow, Screen, ScreenHeader, ScreenState, StatusText, Text } from '@/components';
import { useTheme } from '@/theme';

import { useBlockedScreen } from './hooks';

/**
 * Blocked people (fixes handoff F7; not drawn). Route: app/profile/blocked.tsx (/profile/blocked),
 * outside the tabs (no tab bar), opened from "Blocked people" in Settings.
 *
 * <Screen top 56, padX 16, bottom 0>: glass Back with the serif title
 * (ScreenHeader back-title, screenTitle, as Past requests), the caption "They can't find,
 * message or ask you. They aren't told." 12px below, then one card of rows 16px below it
 * (Card padding "rows"): avatar, first name, and an outlined small "Unblock" pill (label
 * "Unblock Sam") that spins while it works. The list scrolls; 32px below the card.
 *
 * Unblock has no confirm (it can be undone): the row goes, then the toast "Unblocked. Scan in
 * person to connect again.". A failed unblock keeps the row and shows its line under the
 * card. With nobody blocked: EmptyState, and how one blocks. Loading and a failed load: ScreenState.
 */
export function BlockedScreen() {
  const theme = useTheme();
  const { space } = theme;
  const m = useBlockedScreen();

  let body: ReactNode;
  if (m.status === 'loading') {
    body = <ScreenState state="loading" shape="card" foot="none" />;
  } else if (m.status === 'error') {
    body = <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" />;
  } else if (m.empty) {
    body = <EmptyState scene="sleepy" title={m.empty.title} body={m.empty.body} bottomPadding={space[14]} />;
  } else {
    body = (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: space[4], paddingBottom: space[8] }}
        showsVerticalScrollIndicator={false}
      >
        <Card padding="rows">
          {m.rows.map((row, i) => (
            <PersonRow
              key={row.id}
              first={i === 0}
              leading={<Avatar face={row.face} />}
              title={row.firstName}
              trailing={
                <Button
                  label={row.unblockLabel}
                  accessibilityLabel={row.accessibilityLabel}
                  variant="outline"
                  size="sm"
                  loading={row.pending}
                  onPress={row.unblock}
                />
              }
            />
          ))}
        </Card>
        <StatusText tone="danger" style={{ marginTop: space[2], marginHorizontal: space[2] }}>
          {m.error}
        </StatusText>
      </ScrollView>
    );
  }

  return (
    <Screen top={56} padX={16} bottom={0}>
      <ScreenHeader kind="back-title" title={m.title} titleVariant="screenTitle" backLabel={m.backLabel} onBack={m.back} />
      {m.empty ? null : (
        <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: space[3], marginHorizontal: space[2] }}>
          {m.body}
        </Text>
      )}
      {body}
    </Screen>
  );
}
