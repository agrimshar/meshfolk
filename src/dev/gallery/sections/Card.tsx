import { Card, Text } from '@/components';

import { defineSection } from '../types';

function CardSection() {
  return (
    <Card>
      <Text variant="body">A card holds rows, search results and requests. Never glass.</Text>
    </Card>
  );
}

export default defineSection({ title: 'Card', file: 'src/components/Card.tsx', status: 'built', order: 32, Component: CardSection });
