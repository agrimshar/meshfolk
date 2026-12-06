import { useState } from 'react';
import { View } from 'react-native';

import { ChoiceRow, Text } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

const reasons = ['Spam or a scam', 'Harassment or threats', 'Pretending to be someone else', 'Something else'];

/** The Remove popup's two modes (fixes F20): a label and a second line. */
const modes = [
  { key: 'mine', label: 'Only from my network', sub: 'You stop seeing Agrim. Agrim still sees you and can message you.' },
  {
    key: 'both',
    label: 'For both of us',
    sub: "You leave each other's networks. Agrim isn't told, but you'll be gone from theirs. Scan in person to reconnect.",
  },
];

function ChoiceRowSection() {
  const theme = useTheme();
  const [reason, setReason] = useState(reasons[0]);
  const [mode, setMode] = useState(modes[0]!.key);
  return (
    <View>
      <View accessibilityRole="radiogroup">
        {reasons.map((r, i) => (
          <ChoiceRow key={r} first={i === 0} label={r} selected={reason === r} onPress={() => setReason(r)} />
        ))}
      </View>
      <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: theme.space[6], marginBottom: theme.space[2] }}>
        With sub (Remove from network)
      </Text>
      <View accessibilityRole="radiogroup">
        {modes.map((m, i) => (
          <ChoiceRow
            key={m.key}
            first={i === 0}
            label={m.label}
            sub={m.sub}
            selected={mode === m.key}
            onPress={() => setMode(m.key)}
          />
        ))}
      </View>
    </View>
  );
}

export default defineSection({ title: 'ChoiceRow', file: 'src/components/ChoiceRow.tsx', status: 'built', order: 44, Component: ChoiceRowSection });
