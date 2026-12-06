import { View } from 'react-native';

import { SectionLabel } from '@/components';

import { defineSection } from '../types';

function SectionLabelSection() {
  return (
    <View>
      <SectionLabel text="Needs an answer" spacing="list" />
      <SectionLabel text="Through your connections" spacing="cardFirst" />
      <SectionLabel text="Already connected" spacing="card" />
      <SectionLabel text="Suggested from your sentence" spacing="popup" />
    </View>
  );
}

export default defineSection({ title: 'SectionLabel', file: 'src/components/SectionLabel.tsx', status: 'built', order: 31, Component: SectionLabelSection });
