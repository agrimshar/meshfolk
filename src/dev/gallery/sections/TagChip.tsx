import { View } from 'react-native';

import { AddChip, Card, ChipRow, TagChip } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

function TagChipSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="match and default (search results)">
        <ChipRow>
          <TagChip tag="fundraising" tone="match" />
          <TagChip tag="startups" />
          <TagChip tag="angel-investing" />
        </ChipRow>
      </Sample>
      <Sample label="outline, removable (Your profile)">
        <ChipRow>
          <TagChip tag="python" tone="outline" onRemove={noop} />
          <TagChip tag="data-engineering" tone="outline" onRemove={noop} />
          <AddChip onPress={noop} />
        </ChipRow>
      </Sample>
      <Sample label="on a card: match, default, outline">
        <Card>
          <ChipRow>
            <TagChip tag="fundraising" tone="match" />
            <TagChip tag="startups" onRemove={noop} />
            <TagChip tag="python" tone="outline" />
          </ChipRow>
        </Card>
      </Sample>
      <Sample label="a tag wider than its row wraps">
        <View style={{ width: 180 }}>
          <TagChip tag="community-supported-agriculture" onRemove={noop} />
        </View>
      </Sample>
      <Sample label="pressable suggestion (onboarding)">
        <ChipRow>
          <TagChip tag="product-design" onPress={noop} />
        </ChipRow>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'TagChip', file: 'src/components/TagChip.tsx', status: 'built', order: 37, Component: TagChipSection });
