import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

import { Avatar, Button, Card, PersonRow, Screen, ScreenHeader, Text } from '@/components';
import { ProfileLoading, ProfileProblem } from '@/features/profile/states';
import { useTheme } from '@/theme';

import { useBlockedScreen } from './hooks';

/**
 * Blocked (fixes handoff F7; not drawn). Route: app/profile/blocked.tsx (/profile/blocked),
 * outside the tabs (no tab bar), opened from the "Blocked" row on Your profile.
 *
 * <Screen top 56, padX 16, bottom 0>: glass Back ("Back") with the serif title "Blocked"
 * (ScreenHeader back-title, screenTitle, as Past requests), the caption "They can't find,
 * message or ask you. They aren't told." 12px below, then one card of rows 16px below it
 * (Card padding "rows"): avatar, first name, and an outlined small "Unblock" pill (label
 * "Unblock Sam") that spins while it works. The list scrolls; 32px below the card.
 *
 * Unblock has no confirm (it can be undone): the row goes, then the toast "Unblocked. Scan in
 * person to connect again.". A failed unblock keeps the row and shows its line under the
 * card. With nobody blocked: "Nobody blocked." Loading and a failed load use the profile
 * screens' spinner and "Try again".
 */
export function BlockedScreen() {
  const theme = useTheme();
  const { space } = theme;
  const m = useBlockedScreen();

  let body: ReactNode;
  if (m.status === 'loading') {
    body = <ProfileLoading />;
  } else if (m.status === 'error') {
    body = <ProfileProblem text={m.error ?? ''} onRetry={m.retry} />;
  } else if (m.emptyLine) {
    body = (
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[6], marginHorizontal: space[2] }}>
        {m.emptyLine}
      </Text>
    );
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
        {m.error ? (
          <Text variant="caption" color="error" accessibilityRole="alert" style={{ marginTop: space[2], marginHorizontal: space[2] }}>
            {m.error}
          </Text>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <Screen top={56} padX={16} bottom={0}>
      <ScreenHeader kind="back-title" title={m.title} titleVariant="screenTitle" backLabel={m.backLabel} onBack={m.back} />
      <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: space[3], marginHorizontal: space[2] }}>
        {m.body}
      </Text>
      {body}
    </Screen>
  );
}
