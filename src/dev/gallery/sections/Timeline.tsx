import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Timeline, type TimelineEntry } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const DAYS: readonly TimelineEntry[] = [
  { id: 'a', title: 'Met in person', detail: 'Nov 12' },
  { id: 'b', title: 'Met again' },
  { id: 'c', title: 'Sam introduced you to Priya', detail: 'Yesterday', face: 11 },
  { id: 'd', title: 'Met again', detail: 'Today' },
];

/** The beads stay on their lines when a day comes at the end, in front, or goes. */
function Growing() {
  const [shown, setShown] = useState([0, 1]);
  const next = shown[shown.length - 1] + 1;
  return (
    <View style={{ gap: 16 }}>
      <Row>
        <Button size="sm" variant="tonal" label="Add a day" disabled={next >= DAYS.length} onPress={() => setShown([...shown, next])} />
        <Button size="sm" variant="outline" label="Drop the first" disabled={shown.length < 2} onPress={() => setShown(shown.slice(1))} />
        <Button size="sm" variant="outline" label="One in front" disabled={shown[0] === 0} onPress={() => setShown([shown[0] - 1, ...shown])} />
      </Row>
      <Timeline draw seed="sam" accessibilityLabel="A story that grows" entries={shown.map((i) => DAYS[i])} />
    </View>
  );
}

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
      <Sample label="A day is added: the thread goes on from the last one">
        <Growing />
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
