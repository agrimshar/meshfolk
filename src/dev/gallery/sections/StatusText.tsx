import { useState } from 'react';
import { View } from 'react-native';

import { Button, icons, StatusText } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

/** The words come, change and go; a screen reader says each one. */
function LiveSample() {
  const [step, setStep] = useState(0);
  const lines = [null, 'Tidying…', "You're offline. Try again when you're back."];
  const words = lines[step % lines.length];
  return (
    <View style={{ gap: 12, alignItems: 'flex-start' }}>
      <StatusText tone={step % lines.length === 2 ? 'danger' : 'quiet'}>{words}</StatusText>
      <Button label="Next line" size="sm" variant="tonal" onPress={() => setStep((s) => s + 1)} />
    </View>
  );
}

function StatusTextSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="quiet (a hint, progress)">
        <StatusText>Tidying…</StatusText>
      </Sample>
      <Sample label="danger, wrapping">
        <StatusText tone="danger">Your message did not send. Check your connection and try again in a moment.</StatusText>
      </Sample>
      <Sample label="caution, positive, info">
        <View style={{ gap: 8 }}>
          <StatusText tone="caution">Three people is the most for one request.</StatusText>
          <StatusText tone="positive">Saved</StatusText>
          <StatusText tone="info" icon={icons.offline}>
            Sends when you are back.
          </StatusText>
        </View>
      </Sample>
      <Sample label="danger, centred, bodySmall">
        <StatusText tone="danger" variant="bodySmall" align="center">
          Something went wrong. Try again.
        </StatusText>
      </Sample>
      <Sample label="live">
        <LiveSample />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'StatusText', file: 'src/components/StatusText.tsx', status: 'built', order: 49.1, Component: StatusTextSection });
