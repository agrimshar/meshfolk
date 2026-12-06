import { View } from 'react-native';

import { Text } from '@/components';
import { textVariants, type TextVariant } from '@/theme';

import { defineSection } from '../types';

function TextSection() {
  return (
    <View style={{ gap: 8 }}>
      {(Object.keys(textVariants) as TextVariant[]).map((v) => (
        <Text key={v} variant={v}>
          {v}: Who knows fundraising?
        </Text>
      ))}
      <Text variant="body" color="onSurfaceVariant">
        onSurfaceVariant: Names stay private.
      </Text>
    </View>
  );
}

export default defineSection({ title: 'Text', file: 'src/components/Text.tsx', status: 'built', order: 10, Component: TextSection });
