import { View } from 'react-native';

import { Card, StatusPill } from '@/components';

import { defineSection } from '../types';
import { Row } from '../ui';

function Pills() {
  return (
    <Row gap={8}>
      <StatusPill status="waiting" />
      <StatusPill status="accepted" />
      <StatusPill status="closed" />
    </Row>
  );
}

function StatusPillSection() {
  return (
    <View style={{ gap: 12 }}>
      <Pills />
      <Card>
        <Pills />
      </Card>
    </View>
  );
}

export default defineSection({ title: 'StatusPill', file: 'src/components/StatusPill.tsx', status: 'built', order: 41, Component: StatusPillSection });
