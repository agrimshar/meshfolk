import { useState } from 'react';

import { SegmentedControl } from '@/components';

import { defineSection } from '../types';

function SegmentedControlSection() {
  const [value, setValue] = useState<'requests' | 'chats'>('requests');
  return (
    <SegmentedControl
      accessibilityLabel="Inbox"
      value={value}
      onChange={setValue}
      segments={[
        { key: 'requests', label: 'Requests' },
        { key: 'chats', label: 'Chats', dot: value !== 'chats' },
      ]}
    />
  );
}

export default defineSection({ title: 'SegmentedControl', file: 'src/components/SegmentedControl.tsx', status: 'built', order: 38, Component: SegmentedControlSection });
