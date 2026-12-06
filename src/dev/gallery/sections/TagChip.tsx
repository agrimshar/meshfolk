import { View } from 'react-native';

import { TagChip } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const noop = () => {};

function TagChipSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="match and default (search results)">
        <Row gap={8}>
          <TagChip tag="fundraising" tone="match" />
          <TagChip tag="startups" />
          <TagChip tag="angel-investing" />
        </Row>
      </Sample>
      <Sample label="outline, removable (Your profile)">
        <Row gap={8}>
          <TagChip tag="python" tone="outline" onRemove={noop} />
          <TagChip tag="data-engineering" tone="outline" onRemove={noop} />
        </Row>
      </Sample>
      <Sample label="pressable suggestion (onboarding)">
        <Row gap={8}>
          <TagChip tag="product-design" onPress={noop} />
        </Row>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'TagChip', file: 'src/components/TagChip.tsx', status: 'built', order: 37, Component: TagChipSection });
