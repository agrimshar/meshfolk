import { View } from 'react-native';

import { Icon, icons, Text } from '@/components';

import { defineSection } from '../types';
import { Row } from '../ui';

function IconSection() {
  return (
    <Row gap={16}>
      {(Object.keys(icons) as (keyof typeof icons)[]).map((name) => (
        <View key={name} style={{ width: 72, alignItems: 'center', gap: 4 }}>
          <Icon icon={icons[name]} />
          <Text variant="caption" color="onSurfaceVariant" align="center" numberOfLines={1}>
            {name}
          </Text>
        </View>
      ))}
    </Row>
  );
}

export default defineSection({ title: 'Icon', file: 'src/components/Icon.tsx', status: 'built', order: 11, Component: IconSection });
