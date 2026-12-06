import { View } from 'react-native';

import { Button, EmptyState, icons } from '@/components';

import { defineSection } from '../types';
import { Frame } from '../ui';

function EmptyStateSection() {
  return (
    <View style={{ gap: 16 }}>
      <Frame height={420}>
        <EmptyState scene="alone" title="No connections yet" body="Meet someone in person and scan each other's code." />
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
          action={<Button variant="text" size="sm" label="Past requests" onPress={() => {}} />}
        />
      </Frame>
    </View>
  );
}

export default defineSection({ title: 'EmptyState', file: 'src/components/EmptyState.tsx', status: 'built', order: 33, Component: EmptyStateSection });
