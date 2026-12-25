import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, heading, ListRow, ListSection, Screen, ScreenHeader, StatusText, Text } from '@/components';
import { nav, routes } from '@/lib/nav';
import { useTheme } from '@/theme';

import { useAiHelper } from './dataHooks';
import { aiCopy } from './model';

/**
 * AI helper. Route: app/settings/ai.tsx (/settings/ai), from Settings. One switch, and under it what
 * is sent, what never is and who gets it, so the choice can be made on this page.
 *
 * <Screen top 56, padX 16, bottom 0>: glass Back and the serif title where Settings has them, then
 * everything 24px in, headings in `heading`, 32px between parts. The switch is the one box, 16px in
 * like the cards of Settings.
 */
export function AiHelperScreen() {
  const { space } = useTheme();
  const m = useAiHelper();
  return (
    <Screen top={56} bottom={0} padX={16}>
      <ScreenHeader kind="back-title" title={aiCopy.title} titleVariant="screenTitle" backLabel={aiCopy.back} onBack={() => nav.back(routes.settings)} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space[2], paddingBottom: space[10] }} showsVerticalScrollIndicator={false}>
        <Text variant="body" style={{ marginTop: space[4], marginBottom: space[5] }}>
          {aiCopy.lead}
        </Text>
        <View style={{ marginHorizontal: -space[2] }}>
          <ListSection footer={aiCopy.without}>
            <ListRow label={aiCopy.switchLabel} on={m.on} onChange={m.set} />
          </ListSection>
        </View>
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
