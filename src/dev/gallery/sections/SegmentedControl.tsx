import { useState } from 'react';
import { View } from 'react-native';

import { SegmentedControl } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

function SegmentedControlSection() {
  const theme = useTheme();
  const [value, setValue] = useState<'requests' | 'chats'>('requests');
  const [look, setLook] = useState<'system' | 'light' | 'dark'>('system');
  return (
    <View style={{ gap: theme.space[4] }}>
      <SegmentedControl
        accessibilityLabel="Inbox"
        value={value}
        onChange={setValue}
        segments={[
          { key: 'requests', label: 'Requests' },
          { key: 'chats', label: 'Chats', dot: value !== 'chats' },
        ]}
      />
      <SegmentedControl
        kind="choice"
        accessibilityLabel="Appearance"
        value={look}
        onChange={setLook}
        segments={[
          { key: 'system', label: 'System' },
          { key: 'light', label: 'Light' },
          { key: 'dark', label: 'Dark' },
        ]}
      />
    </View>
  );
}

export default defineSection({ title: 'SegmentedControl', file: 'src/components/SegmentedControl.tsx', status: 'built', order: 38, Component: SegmentedControlSection });
