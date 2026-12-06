import { View } from 'react-native';

import { Wordmark } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

function WordmarkSection() {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[4] }}>
      <Wordmark />
      <Wordmark height={37} />
    </View>
  );
}

export default defineSection({ title: 'Wordmark', file: 'src/components/Wordmark.tsx', status: 'built', order: 14, Component: WordmarkSection });
