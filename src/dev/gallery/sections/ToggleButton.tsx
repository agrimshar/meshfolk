import { useState } from 'react';
import { View } from 'react-native';

import { ToggleButton } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const noop = () => {};

function Live() {
  const [checked, setChecked] = useState(false);
  return (
    <ToggleButton label="Vouch" checked={checked} accessibilityLabel="Vouch for Agrim to Priya" onToggle={() => setChecked((c) => !c)} />
  );
}

function ToggleButtonSection() {
  return (
    <View style={{ gap: 20 }}>
      <Sample label="off, on (the Vouch toggle on a candidate row, fixes F26)">
        <Row gap={8}>
          <ToggleButton label="Vouch" checked={false} accessibilityLabel="Vouch for Agrim to Priya" onToggle={noop} />
          <ToggleButton label="Vouch" checked accessibilityLabel="Vouch for Agrim to Dev" onToggle={noop} />
        </Row>
      </Sample>
      <Sample label="live: tap, Space or Enter toggles">
        <Live />
      </Sample>
    </View>
  );
}

export default defineSection({
  title: 'ToggleButton',
  file: 'src/components/ToggleButton.tsx',
  status: 'built',
  order: 20.5,
  Component: ToggleButtonSection,
});
