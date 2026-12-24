import { View } from 'react-native';

import { Banner, icons } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function BannerSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="offline (50)">
        <Banner icon={icons.offline} text="You're offline. Your answers send when you're back." />
      </Sample>
      <Sample label="with a way on">
        <Banner icon={icons.offline} text="This may be out of date." action={{ label: 'Try again', onPress: noop }} />
      </Sample>
      <Sample label="tones: caution, danger, info, positive">
        <View style={{ gap: 8 }}>
          <Banner tone="caution" icon={icons.notSent} text="This code closes in ten seconds." />
          <Banner tone="danger" icon={icons.notSent} text="One message did not send." action={{ label: 'Try again', onPress: noop }} />
          <Banner tone="info" icon={icons.introduce} text="Sam is choosing who to ask." />
          <Banner tone="positive" icon={icons.accepted} text="You're back. Everything has been sent." />
        </View>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Banner', file: 'src/components/Banner.tsx', status: 'built', order: 49, Component: BannerSection });
