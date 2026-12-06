import { View } from 'react-native';

import { AddChip, ChipRow, TagChip } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function ChipRowSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="start (Your profile, with AddChip)">
        <ChipRow>
          <TagChip tag="python" tone="outline" onRemove={noop} />
          <TagChip tag="data-engineering" tone="outline" onRemove={noop} />
          <TagChip tag="hackathons" tone="outline" onRemove={noop} />
          <AddChip onPress={noop} />
        </ChipRow>
      </Sample>
      <Sample label="center (onboarding)">
        <ChipRow align="center">
          <TagChip tag="product-design" onPress={noop} />
          <TagChip tag="branding" onPress={noop} />
        </ChipRow>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'ChipRow', file: 'src/components/ChipRow.tsx', status: 'built', order: 37.2, Component: ChipRowSection });
