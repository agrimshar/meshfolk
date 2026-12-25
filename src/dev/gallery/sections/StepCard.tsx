import { useState } from 'react';
import { View } from 'react-native';

import { Button, icons, StepCard } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

const noop = () => {};

function StepCardSection() {
  const { space } = useTheme();
  const [shown, setShown] = useState(true);
  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: 'row' }}>
        {shown ? (
          <StepCard
            icon={icons.people}
            face={5}
            title="You met Priya yesterday"
            action={{ label: 'Write a private line', onPress: noop }}
            onDismiss={() => setShown(false)}
          />
        ) : (
          <Button size="sm" variant="tonal" label="Show it again" onPress={() => setShown(true)} />
        )}
      </View>
      <View style={{ flexDirection: 'row', width: 260 }}>
        <StepCard icon={icons.people} title="You met Priya and 2 others yesterday" action={{ label: 'Write a private line', onPress: noop }} onDismiss={noop} />
      </View>
      <View style={{ flexDirection: 'row', width: 220 }}>
        <StepCard icon={icons.people} face={1} title="Sam wants to introduce you" action={{ label: 'Read why', onPress: noop }} onDismiss={noop} lines={2} />
      </View>
    </View>
  );
}

export default defineSection({ title: 'StepCard', file: 'src/components/StepCard.tsx', status: 'built', order: 35, Component: StepCardSection });
