import { useState } from 'react';
import { View } from 'react-native';

import { Button, Confetti, Figure } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

function ConfettiSection() {
  const theme = useTheme();
  const [run, setRun] = useState(0);
  return (
    <View style={{ alignItems: 'center', gap: theme.space[4], paddingVertical: theme.space[14] }}>
      <View style={{ height: 180, alignSelf: 'stretch', alignItems: 'center' }}>
        <Confetti key={run} />
        <Figure scene="highfive" height={180} />
      </View>
      <Button label="Replay" variant="tonal" size="sm" onPress={() => setRun((n) => n + 1)} />
    </View>
  );
}

export default defineSection({ title: 'Confetti', file: 'src/components/Confetti.tsx', status: 'built', order: 64, Component: ConfettiSection });
