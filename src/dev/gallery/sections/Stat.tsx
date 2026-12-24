import { View } from 'react-native';

import { Stat } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

/** Facts and time left. Never people counted, a score or a streak. */
function StatSection() {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space[6], rowGap: space[5] }}>
      <View style={{ flexGrow: 1, flexBasis: 128 }}>
        <Stat value="7 days" label="An ask stays open this long" />
      </View>
      <View style={{ flexGrow: 1, flexBasis: 128 }}>
        <Stat value="4:32" label="Left on your code" />
      </View>
    </View>
  );
}

export default defineSection({ title: 'Stat', file: 'src/components/Stat.tsx', status: 'built', order: 32, Component: StatSection });
