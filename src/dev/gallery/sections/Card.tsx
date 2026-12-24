import { View } from 'react-native';

import { Button, Card, Text } from '@/components';

import { defineSection } from '../types';

function CardSection() {
  return (
    <Card>
      <View style={{ gap: 12, alignItems: 'flex-start' }}>
        <Text variant="body">A card holds rows, search results and requests. Never glass.</Text>
        <Button label="Tonal on a card" variant="tonal" size="sm" onPress={() => {}} />
      </View>
    </Card>
  );
}

export default defineSection({ title: 'Card', file: 'src/components/Card.tsx', status: 'built', order: 32, Component: CardSection });
