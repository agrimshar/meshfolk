import { View } from 'react-native';

import { Button, SectionLabel, Text } from '@/components';
import { useTheme } from '@/theme';

import { OfferCard } from './OfferCard';
import { pairCopy } from './pairModel';
import { Page } from './Page';
import { usePair, type PairParams } from './usePair';
import { Waiting } from './WriteStep';

/**
 * Exactly what each of the two will get: their own card, as it stands in their Inbox, without its
 * buttons. Over both, what a yes opens; under them "Ask them both".
 */
export function SeeStep(pair: PairParams) {
  const { space } = useTheme();
  const m = usePair(pair, 'see');
  if (m.status !== 'ready') return <Waiting m={m} />;
  return (
    <Page
      title={pairCopy.see}
      backLabel={pairCopy.back}
      onBack={m.back}
      error={m.askError}
      foot={<Button label={pairCopy.ask} block haptic loading={m.asking} onPress={m.ask} />}
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[3], marginHorizontal: space[2] }}>
        {pairCopy.outcome}
      </Text>
      {m.lines.map((line) => (
        <View key={line.id}>
          <SectionLabel text={pairCopy.sees(line.firstName)} spacing="list" />
          <OfferCard offer={line.card} />
        </View>
      ))}
    </Page>
  );
}
