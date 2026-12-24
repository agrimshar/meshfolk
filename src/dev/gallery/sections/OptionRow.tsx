import { useState } from 'react';
import { View } from 'react-native';

import { OptionGroup } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

function OptionRowSection() {
  const { space } = useTheme();
  const [length, setLength] = useState<'day' | 'week' | 'until'>('week');
  const [scheme, setScheme] = useState<'system' | 'light' | null>(null);
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="One picked, one that cannot be">
        <OptionGroup
          accessibilityLabel="How long do you want to rest?"
          value={length}
          onChange={setLength}
          options={[
            { key: 'day', label: 'Until tomorrow' },
            { key: 'week', label: 'For a week', description: 'New asks wait. People see that you answer later, not why.' },
            { key: 'until', label: 'Until a day you pick', description: 'Finish your profile first.', disabled: true },
          ]}
        />
      </Sample>
      <Sample label="None picked yet">
        <OptionGroup
          accessibilityLabel="Appearance"
          value={scheme}
          onChange={setScheme}
          options={[
            { key: 'system', label: 'Same as this phone' },
            { key: 'light', label: 'Always light' },
          ]}
        />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'OptionRow', file: 'src/components/OptionRow.tsx', status: 'built', order: 29, Component: OptionRowSection });
