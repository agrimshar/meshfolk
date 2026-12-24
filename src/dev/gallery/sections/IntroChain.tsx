import { useState } from 'react';
import { View } from 'react-native';

import { Button, IntroChain } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function IntroChainSection() {
  const [asked, setAsked] = useState(false);
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Before an ask, and once it is with them. 64px faces; 48px under 360 wide, so the chain clears a popup's close button (narrow the window to 320)">
        <IntroChain myFace={0} mutualFace={1} mutualName="Sam" asked={asked} />
        <Button label={asked ? 'Again' : 'Send'} size="sm" variant="tonal" onPress={() => setAsked(!asked)} style={{ alignSelf: 'flex-start' }} />
      </Sample>
      <Sample label="My open ask">
        <IntroChain myFace={0} mutualFace={1} mutualName="Sam" asked />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'IntroChain', file: 'src/components/IntroChain.tsx', status: 'built', order: 17.1, Component: IntroChainSection });
