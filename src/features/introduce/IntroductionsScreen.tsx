import { View } from 'react-native';

import { Button, EmptyState, JoinedFaces, ScreenState, Text } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import { madeCopy, type MadeVM } from './madeModel';
import { wordsVariant } from './offerModel';
import { Page } from './Page';
import { useIntroductions } from './useIntroductions';

/**
 * "Introductions you made". Route: app/introductions.tsx, over the tabs, from People. A private
 * keepsake: the two faces joined by the thread of my own network, the day, and under them what
 * people wrote to me. No total, nothing about what became of them, nothing to open. Empty, it says how
 * an introduction works.
 */
export function IntroductionsScreen() {
  const { space } = useTheme();
  const m = useIntroductions();
  return (
    <Page
      title={madeCopy.title}
      backLabel={madeCopy.back}
      onBack={m.back}
      foot={m.status === 'ready' && m.introduce ? <Button label={madeCopy.introduce} block onPress={m.introduce} /> : undefined}
    >
      {m.status === 'loading' ? <ScreenState state="loading" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'empty' ? (
        <EmptyState scene="string" title={m.empty.title} body={m.empty.body} primaryAction={m.empty.action} bottomPadding={space[14]} />
      ) : null}
      {m.status === 'ready' ? (
        <View style={{ marginTop: space[3], marginHorizontal: space[2] }}>
          <Text variant="body" color="onSurfaceVariant">
            {madeCopy.private}
          </Text>
          {m.rows.map((row) => (
            <Introduction key={row.id} row={row} />
          ))}
        </View>
      ) : null}
    </Page>
  );
}

function Introduction({ row }: { row: MadeVM }) {
  const { layout, space } = useTheme();
  const large = useFontScale() >= layout.largeText;
  return (
    <View style={{ marginTop: space[8] }}>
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
