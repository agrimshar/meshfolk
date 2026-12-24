import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, heading, icons, IconButton, ListRow, ListSection, Screen, StatusText, Text } from '@/components';
import { nav, routes } from '@/lib/nav';
import { useTheme } from '@/theme';

import { useAiHelper } from './dataHooks';
import { aiCopy } from './model';

/**
 * AI helper. Route: app/settings/ai.tsx (/settings/ai), from Settings. One switch, and under it what
 * is sent, what never is and who gets it, so the choice can be made on this page.
 *
 * Built like the pages of words (LegalPageView): <Screen top 56, padX 24>, glass Back that stays,
 * the title in `display`, headings in `heading`, 32px between parts. The switch is the one box.
 */
export function AiHelperScreen() {
  const { space } = useTheme();
  const m = useAiHelper();
  return (
    <Screen top={56} bottom={0} padX={24}>
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon={icons.back} accessibilityLabel={aiCopy.back} onPress={() => nav.back(routes.settings)} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space[10] }} showsVerticalScrollIndicator={false}>
        <Text variant="display" accessibilityRole="header" style={{ marginTop: space[6] }}>
          {aiCopy.title}
        </Text>
        <Text variant="body" style={{ marginTop: space[3], marginBottom: space[5] }}>
          {aiCopy.lead}
        </Text>
        <ListSection footer={aiCopy.without}>
          <ListRow label={aiCopy.switchLabel} on={m.on} onChange={m.set} />
        </ListSection>
        <StatusText tone="danger" style={{ marginTop: space[2] }}>
          {m.error}
        </StatusText>

        <Part title={aiCopy.sentTitle}>
          {aiCopy.sent.map(({ when, what }) => (
            <View key={when}>
              <Text variant="bodyStrong">{when}</Text>
              <Text variant="body" color="onSurfaceVariant">
                {what}
              </Text>
            </View>
          ))}
        </Part>
        <Part title={aiCopy.neverTitle}>
          <Text variant="body">{aiCopy.never}</Text>
        </Part>
        <Part title={aiCopy.toTitle}>
          <Text variant="body">{aiCopy.to}</Text>
          <Button label={aiCopy.policy} variant="outline" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => nav.push(routes.privacy)} />
        </Part>
      </ScrollView>
    </Screen>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ marginTop: space[8], gap: space[3] }}>
      <Text variant="heading" {...heading(2)}>
        {title}
      </Text>
      {children}
    </View>
  );
}
