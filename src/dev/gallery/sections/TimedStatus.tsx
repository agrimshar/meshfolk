import { View } from 'react-native';

import { Avatar, Card, PersonRow, TimedStatus } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function TimedStatusSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="today, this week, older (fixes F25)">
        <Row gap={12}>
          <TimedStatus status="waiting" time="9:41" />
          <TimedStatus status="accepted" time="Tue" />
          <TimedStatus status="closed" time="Nov 28" />
        </Row>
      </Sample>
      <Sample label="in a Your requests row">
        <Card padding="rows">
          <PersonRow
            first
            leading={<Avatar face={1} />}
            title="You asked Sam"
            subtitle="I am looking for someone who has raised a seed round. Would you introduce me?"
            trailing={<TimedStatus status="waiting" time="9:41" />}
            accessibilityLabel="You asked Sam. I am looking for someone who has raised a seed round. Would you introduce me? Waiting. 9:41 AM"
            onPress={() => {}}
          />
          <PersonRow
            leading={<Avatar face={3} />}
            title="You asked Noor"
            subtitle="Someone who knows ML hiring"
            trailing={<TimedStatus status="closed" time="Nov 28, 2025" />}
            onPress={() => {}}
          />
        </Card>
      </Sample>
    </View>
  );
}

export default defineSection({
  title: 'TimedStatus',
  file: 'src/components/TimedStatus.tsx',
  status: 'built',
  order: 41.5,
  Component: TimedStatusSection,
});
