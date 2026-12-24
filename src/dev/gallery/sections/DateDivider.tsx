import { View } from 'react-native';

import { chatDay, DateDivider } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

const NOW = new Date(2026, 11, 24, 12);
const ago = (days: number) => new Date(2026, 11, 24 - days, 9);

function DateDividerSection() {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[1] }}>
      {[400, 42, 3, 1, 0].map((days) => (
        <DateDivider key={days} label={chatDay(ago(days), NOW)} />
      ))}
    </View>
  );
}

export default defineSection({ title: 'DateDivider', file: 'src/components/DateDivider.tsx', status: 'built', order: 53, Component: DateDividerSection });
