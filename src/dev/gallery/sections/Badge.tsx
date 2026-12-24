import { View } from 'react-native';

import { Badge, Card, icons } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function BadgeSection() {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[5] }}>
      <Sample label="Quiet, on the paper">
        <Row gap={8}>
          <Badge label="Paused" />
          <Badge label="New" tone="info" />
          <Badge label="Kept" tone="positive" icon={icons.accepted} />
          <Badge label="Off in Settings" tone="caution" />
          <Badge label="Not sent" tone="danger" icon={icons.notSent} />
        </Row>
      </Sample>
      <Sample label="Solid">
        <Row gap={8}>
          <Badge label="Paused" solid />
          <Badge label="New" tone="info" solid />
          <Badge label="Kept" tone="positive" icon={icons.accepted} solid />
          <Badge label="Off in Settings" tone="caution" solid />
          <Badge label="Not sent" tone="danger" icon={icons.notSent} solid />
        </Row>
      </Sample>
      <Card>
        <Row gap={8}>
          <Badge label="Paused" />
          <Badge label="New" tone="info" />
          <Badge label="Kept" tone="positive" />
          <Badge label="A longer label that has to wrap when the text is large" tone="caution" />
        </Row>
      </Card>
    </View>
  );
}

export default defineSection({ title: 'Badge', file: 'src/components/Badge.tsx', status: 'built', order: 31, Component: BadgeSection });
