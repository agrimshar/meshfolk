import { View } from 'react-native';

import { Button, PaperSheet, Text, Timeline } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

function PaperSheetSection() {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[8] }}>
      <Sample label="Torn on both sides, to the edges of the screen">
        <PaperSheet>
          <Text variant="popupTitle">Your story</Text>
          <View style={{ marginTop: space[3] }}>
            <Timeline
              seed="sam"
              entries={[
                { id: 'a', title: 'Met in person', detail: 'Nov 12' },
                { id: 'b', title: 'Met again', detail: 'Design Night' },
              ]}
            />
          </View>
        </PaperSheet>
      </Sample>
      <Sample label="Band tone, torn below">
        <PaperSheet tone="band" torn="bottom">
          <Text>What you kept about Sam stays on this page.</Text>
        </PaperSheet>
      </Sample>
      <Sample label="Torn above, to the end of the screen">
        <PaperSheet torn="top">
          <Text>Two people know someone who can help.</Text>
          <Button size="sm" variant="tonal" label="Look" onPress={() => {}} style={{ alignSelf: 'flex-start', marginTop: space[3] }} />
        </PaperSheet>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'PaperSheet', file: 'src/components/PaperSheet.tsx', status: 'built', order: 36, Component: PaperSheetSection });
