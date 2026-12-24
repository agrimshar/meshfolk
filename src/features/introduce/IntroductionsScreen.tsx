import { View } from 'react-native';

import { Button, EmptyState, JoinedFaces, ScreenState, Text } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import { madeCopy, type MadeVM } from './madeModel';
import { wordsVariant } from './offerModel';
import { Page } from './Page';
import { useIntroductions } from './useIntroductions';

/**
 * "Introductions you made". Route: app/introductions.tsx, over the tabs, from People. A private
 * keepsake of those that opened: the two faces joined by the thread of my own network, the day, and
 * under them what people wrote to me. No total, nothing about what became of them, nothing to open.
 * What still waits stands in the Inbox. Empty, it says how an introduction works.
 */
export function IntroductionsScreen() {
  const { space } = useTheme();
  const m = useIntroductions();
  return (
    <Page
      title={madeCopy.title}
      backLabel={madeCopy.back}
      onBack={m.back}
      rows={m.status === 'ready' ? { data: m.rows, keyOf: (row) => row.id, render: (row) => <Introduction row={row} /> } : undefined}
      foot={m.status === 'ready' && m.introduce ? <Button label={madeCopy.introduce} block onPress={m.introduce} /> : undefined}
    >
      {m.status === 'loading' ? <ScreenState state="loading" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'empty' ? (
        <EmptyState scene="string" title={m.empty.title} body={m.empty.body} primaryAction={m.empty.action} bottomPadding={space[14]} />
      ) : null}
      {m.status === 'ready' ? (
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[3], marginHorizontal: space[2] }}>
          {madeCopy.private}
        </Text>
      ) : null}
    </Page>
  );
}

function Introduction({ row }: { row: MadeVM }) {
  const { layout, space } = useTheme();
  const large = useFontScale() >= layout.largeText;
  return (
    <View style={{ marginTop: space[8], marginHorizontal: space[2] }}>
      <View
        accessible
        accessibilityLabel={row.accessibilityLabel}
        style={large ? { gap: space[3] } : { flexDirection: 'row', alignItems: 'center', gap: space[4] }}
      >
        <JoinedFaces first={row.first} second={row.second} seed={row.id} size="md" />
        <View style={large ? null : { flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong">{row.names}</Text>
          <Text variant="bodySmall" color="onSurfaceVariant">
            {row.date}
          </Text>
        </View>
      </View>
      {row.thanks.map((t) => (
        <View key={t.key} accessible style={{ marginTop: space[4] }}>
          <Text variant="label" color="onSurfaceVariant">
            {t.by}
          </Text>
          <Text variant={wordsVariant(t.text)} style={{ marginTop: space[1] }}>
            {t.text}
          </Text>
        </View>
      ))}
    </View>
  );
}
