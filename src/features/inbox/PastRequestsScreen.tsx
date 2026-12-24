import type { ReactNode } from 'react';

import { Card, EmptyState, Screen, ScreenHeader, ScreenState, SectionLabel, TabScrollView, Text, usePopupSwitch } from '@/components';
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

function Months({ m }: { m: PastRequestsModel }) {
  return (
    <TabScrollView>
      {m.sections.map((section) => (
        <SectionCard key={section.key} label={section.label}>
          {section.rows.map((row, index) => (
            <RequestRow
              key={row.id}
              face={row.face}
              title={row.title}
              ask={row.ask}
              line={row.line}
              accessibilityLabel={row.accessibilityLabel}
              first={index === 0}
              onOpen={m.opener(row)}
            />
          ))}
        </SectionCard>
      ))}
    </TabScrollView>
  );
}

function SectionCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <SectionLabel text={label} spacing="list" />
      <Card padding="rows">{children}</Card>
    </>
  );
}
