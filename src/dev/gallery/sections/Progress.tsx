import { useState } from 'react';
import { View } from 'react-native';

import { Button, Progress } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function ProgressSection() {
  const { space } = useTheme();
  const [step, setStep] = useState(2);
  return (
    <View style={{ gap: space[5] }}>
      <Sample label="Moves">
        <Progress step={step} of={4} text />
        <Row>
          <Button size="sm" variant="tonal" label="Back" disabled={step === 1} onPress={() => setStep(step - 1)} />
          <Button size="sm" variant="tonal" label="Next" disabled={step === 4} onPress={() => setStep(step + 1)} />
        </Row>
      </Sample>
      <Sample label="First of three">
        <Progress step={1} of={3} />
      </Sample>
      <Sample label="Last of two">
        <Progress step={2} of={2} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Progress', file: 'src/components/Progress.tsx', status: 'built', order: 28, Component: ProgressSection });
