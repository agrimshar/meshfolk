import { useState } from 'react';
import { View } from 'react-native';

import { CheckRow } from '@/components';

import { defineSection } from '../types';

function CheckRowSection() {
  const [block, setBlock] = useState(true);
  const [long, setLong] = useState(false);
  return (
    <View>
      <CheckRow label="Also block Sam" checked={block} onToggle={() => setBlock((v) => !v)} />
      <CheckRow
        label="Tell me when two people I introduced have met each other for the first time"
        checked={long}
        onToggle={() => setLong((v) => !v)}
      />
      <CheckRow label="Also block Wolfeschlegelsteinhausenbergerdorffmeyer" checked={long} onToggle={() => setLong((v) => !v)} />
    </View>
  );
}

export default defineSection({ title: 'CheckRow', file: 'src/components/CheckRow.tsx', status: 'built', order: 44.1, Component: CheckRowSection });
