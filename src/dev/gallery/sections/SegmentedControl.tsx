import { useState } from 'react';
import { View } from 'react-native';

import { Card, icons, SegmentedControl } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

function SegmentedControlSection() {
  const theme = useTheme();
  const [value, setValue] = useState<'requests' | 'chats'>('requests');
  // At large text its first label takes two lines beside the other: the two stand under each other.
  const [order, setOrder] = useState<'recent' | 'name'>('recent');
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
          { key: 'system', label: 'System', icon: icons.appearanceSystem },
          { key: 'light', label: 'Light', icon: icons.appearanceLight },
          { key: 'dark', label: 'Dark', icon: icons.appearanceDark },
        ]}
      />
      <SegmentedControl
        kind="choice"
        accessibilityLabel="Order"
        value={order}
        onChange={setOrder}
        segments={[
          { key: 'recent', label: 'Recently met' },
          { key: 'name', label: 'Name' },
        ]}
      />
      <Card>
        <SegmentedControl
          accessibilityLabel="On a card"
          value={value}
          onChange={setValue}
          segments={[
            { key: 'requests', label: 'Requests', dot: value !== 'requests' },
            { key: 'chats', label: 'Chats' },
          ]}
        />
      </Card>
    </View>
  );
}

export default defineSection({ title: 'SegmentedControl', file: 'src/components/SegmentedControl.tsx', status: 'built', order: 38, Component: SegmentedControlSection });
