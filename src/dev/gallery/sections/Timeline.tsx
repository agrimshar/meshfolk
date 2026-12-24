import { View } from 'react-native';

import { Card, Timeline } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

function TimelineSection() {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="One line looks finished too">
        <Timeline seed="sam" accessibilityLabel="Your story with Sam" entries={[{ id: 'a', title: 'Met in person', detail: 'Nov 12' }]} />
      </Sample>
      <Sample label="Two days">
        <Timeline
          seed="priya"
          accessibilityLabel="Your story with Priya"
          entries={[
            { id: 'a', title: 'Met in person', detail: 'Nov 12' },
            { id: 'b', title: 'Met again', detail: 'Design Night' },
          ]}
        />
      </Sample>
      <Sample label="Not met yet, and a face at the end: the thread ends plain. Both draw themselves once">
        <View style={{ gap: space[6] }}>
          <Timeline
            draw
            seed="jia"
            entries={[
              { id: 'a', title: 'Sam introduced you', detail: 'Oct 3', face: 3, open: true },
              { id: 'b', title: 'Not met in person yet', detail: "When you meet, scan each other's code.", open: true },
            ]}
          />
          <Timeline
            draw
            seed="sam"
            entries={[
              { id: 'a', title: 'Met in person', detail: 'Nov 12' },
              { id: 'b', title: 'Sam introduced you to Priya', detail: 'Yesterday', face: 11 },
            ]}
          />
        </View>
      </Sample>
      <Sample label="Introduced first, then met; a face when it is about someone else">
        <Timeline
          seed="lena"
          accessibilityLabel="Your story with Lena"
          entries={[
            { id: 'a', title: 'Sam introduced you', detail: 'Oct 3', face: 3, open: true },
            { id: 'b', title: 'You started to write', detail: 'Oct 4', open: true },
            { id: 'c', title: 'Met in person', detail: 'Nov 12' },
            { id: 'd', title: 'Lena introduced you to Mo, who runs the bakery on the corner of the square', detail: 'Nov 20, after the long talk about bread at Design Night', face: 11 },
            { id: 'e', title: 'Met again', detail: 'Dec 2' },
          ]}
        />
      </Sample>
      <Sample label="On a card">
        <Card>
          <Timeline
            seed="mo"
            entries={[
              { id: 'a', title: 'Sam introduced you', detail: 'Oct 3', open: true },
              { id: 'b', title: 'Met in person', detail: 'Nov 12' },
            ]}
          />
        </Card>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Timeline', file: 'src/components/Timeline.tsx', status: 'built', order: 46, Component: TimelineSection });
