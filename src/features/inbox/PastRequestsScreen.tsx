import type { ReactNode } from 'react';

import {
  Avatar,
  Card,
  PersonRow,
  Screen,
  ScreenHeader,
  SectionLabel,
  TabScrollView,
  Text,
  TimedStatus,
  usePopupSwitch,
} from '@/components';
import { useTheme } from '@/theme';

import { usePastRequests } from './hooks';
import { RequestPopup } from './popups/RequestPopup';
import { ErrorState, LoadingState } from './states';

/**
 * Past requests (46-PastRequests). Route: app/(tabs)/inbox/past-requests.tsx (inside the
 * tabs: the frame draws the tab bar).
 *
 * Fixed: glass Back ("Back to Inbox") with the serif title, and the caption. Under them the
 * months scroll under the tab bar: a section label per month ("December", "November 2025"),
 * then one card of rows, each with the time caption over the status pill (<TimedStatus>,
 * fixes F25, F27), newest first. Nothing here can be answered: a row opens an accepted
 * request's group chat, or (my own request) the request popup; every other row is not a
 * button. A mutual's row is "You vouched for Leo" over "To Priya" (frame 46); with two or
 * more people it lists each one's status ("Priya: Waiting. Ravi: Closed.", fixes F26) on as
 * many lines as it needs. Every other subtitle takes up to two lines, and under
 * `layout.rowStackWidth` the time and status go under the text (fixes F27 at 320).
 */
export function PastRequestsScreen() {
  const theme = useTheme();
  const m = usePastRequests();
  const popup = usePopupSwitch(m.popup);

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
                subtitleLines={row.subtitleWraps ? undefined : 2}
                subtitleOneLine={!row.subtitleWraps}
                trailing={<TimedStatus status={row.status} time={row.time} />}
                stackOnNarrow
                accessibilityLabel={row.accessibilityLabel}
                onPress={row.href || row.mine ? () => m.open(row) : undefined}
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
      {popup.mounted ? (
        <RequestPopup key={popup.mounted} visible={popup.visible} requestId={popup.mounted} onClose={m.closePopup} />
      ) : null}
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
