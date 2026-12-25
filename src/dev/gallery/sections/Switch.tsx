import { useState } from 'react';

import { Switch } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function SwitchSection() {
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  return (
    <Row gap={24}>
      <Sample label="On">
        <Switch accessibilityLabel="Messages" value={on} onValueChange={setOn} />
      </Sample>
      <Sample label="Off">
        <Switch accessibilityLabel="Introductions" value={off} onValueChange={setOff} />
      </Sample>
      <Sample label="On, disabled">
        <Switch accessibilityLabel="Asks" value disabled onValueChange={() => {}} />
      </Sample>
      <Sample label="Off, disabled">
        <Switch accessibilityLabel="Tips" value={false} disabled onValueChange={() => {}} />
      </Sample>
    </Row>
  );
}

export default defineSection({ title: 'Switch', file: 'src/components/Switch.tsx', status: 'built', order: 27, Component: SwitchSection });
