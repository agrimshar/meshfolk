import type { ReactNode } from 'react';

import { Avatar, Card, PersonRow, Screen, ScreenHeader, SectionLabel, StatusPill, TabScrollView, Text } from '@/components';
import { useTheme } from '@/theme';

import { usePastRequests } from './hooks';
import { ErrorState, LoadingState } from './states';

/**
 * Past requests (46-PastRequests). Route: app/(tabs)/inbox/past-requests.tsx (inside the
 * tabs: the frame draws the tab bar).
 *
 * Fixed: glass Back ("Back to Inbox") with the serif title, and the caption. Under them the
 * months scroll under the tab bar: a section label per month, then one card of rows with a
 * status pill. Nothing here can be answered: a row opens only an accepted request's group
 * chat; every other row is not a button.
 */
export function PastRequestsScreen() {
  const theme = useTheme();
  const m = usePastRequests();

  let body: ReactNode;
  if (m.status === 'loading') {
    body = <LoadingState />;
  } else if (m.status === 'error') {
    body = <ErrorState text={m.error ?? ''} onRetry={m.retry} />;
  } else if (m.empty) {
    body = (
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[6], marginHorizontal: theme.space[2] }}>
        {m.empty}
      </Text>
    );
  } else {
    body = (
      <TabScrollView>
        {m.sections.map((section) => (
          <SectionBlock key={section.key} label={section.label}>
            {section.rows.map((row, index) => (
              <PersonRow
                key={row.id}
                first={index === 0}
                leading={<Avatar face={row.face} />}
                title={row.title}
                subtitle={row.subtitle}
                trailing={<StatusPill status={row.status} />}
                accessibilityLabel={row.accessibilityLabel}
                onPress={row.href ? () => m.open(row) : undefined}
              />
            ))}
          </SectionBlock>
        ))}
      </TabScrollView>
    );
  }

  return (
    <Screen top={56} padX={16}>
      <ScreenHeader kind="back-title" title={m.title} titleVariant="screenTitle" backLabel={m.backLabel} onBack={m.back} />
      <Text
        variant="caption"
        color="onSurfaceVariant"
        style={{ marginTop: theme.space[3], marginHorizontal: theme.space[2] }}
      >
        {m.caption}
      </Text>
      {body}
    </Screen>
  );
}

function SectionBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <SectionLabel text={label} spacing="list" />
      <Card padding="rows">{children}</Card>
    </>
  );
}
