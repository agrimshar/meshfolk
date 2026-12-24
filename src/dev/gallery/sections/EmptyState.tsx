import { View } from 'react-native';

import { EmptyState, icons } from '@/components';

import { defineSection } from '../types';
import { Frame } from '../ui';

const noop = () => {};

function EmptyStateSection() {
  return (
    <View style={{ gap: 16 }}>
      <Frame height={420}>
        <EmptyState
          scene="alone"
          title="No connections yet"
          body="Meet someone in person and scan each other's code."
          bottomPadding={0}
        />
      </Frame>
      <Frame height={300}>
        <EmptyState
          icon={icons.cameraOff}
          title="Camera access is off"
          body="Turn it on in Settings to scan someone's code. You can still show yours."
          bottomPadding={40}
        />
      </Frame>
      <Frame height={420}>
        <EmptyState
          scene="airplane"
          title="Nothing here yet"
          body="Requests for intros land here. Check back later."
          quietAction={{ label: 'Past requests', onPress: noop }}
          bottomPadding={0}
        />
      </Frame>
      <Frame height={440}>
        <EmptyState
          scene="wave"
          title="Your people show up here once you meet"
          primaryAction={{ label: 'Show my code', onPress: noop }}
          quietAction={{ label: "Write down what you're looking for", onPress: noop }}
          bottomPadding={0}
        />
      </Frame>
    </View>
  );
}

export default defineSection({ title: 'EmptyState', file: 'src/components/EmptyState.tsx', status: 'built', order: 33, Component: EmptyStateSection });
