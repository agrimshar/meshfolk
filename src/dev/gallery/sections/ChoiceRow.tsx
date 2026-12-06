import { useState } from 'react';
import { View } from 'react-native';

import { ChoiceRow } from '@/components';

import { defineSection } from '../types';

const reasons = ['Spam or a scam', 'Harassment or threats', 'Pretending to be someone else', 'Something else'];

function ChoiceRowSection() {
  const [reason, setReason] = useState(reasons[0]);
  return (
    <View>
      {reasons.map((r, i) => (
        <ChoiceRow key={r} first={i === 0} label={r} selected={reason === r} onPress={() => setReason(r)} />
      ))}
    </View>
  );
}

export default defineSection({ title: 'ChoiceRow', file: 'src/components/ChoiceRow.tsx', status: 'built', order: 44, Component: ChoiceRowSection });
