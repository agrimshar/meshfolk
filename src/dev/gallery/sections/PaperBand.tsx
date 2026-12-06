import { View } from 'react-native';

import { PaperBand } from '@/components';

import { defineSection } from '../types';

function PaperBandSection() {
  return (
    <View style={{ height: 220, overflow: 'hidden' }}>
      <PaperBand tearY={120} clipY={60} />
    </View>
  );
}

export default defineSection({ title: 'PaperBand', file: 'src/components/PaperBand.tsx', status: 'built', order: 39, Component: PaperBandSection });
