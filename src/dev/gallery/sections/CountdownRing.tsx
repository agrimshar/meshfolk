import { CountdownRing } from '@/components';

import { defineSection } from '../types';
import { Row } from '../ui';

function CountdownRingSection() {
  return (
    <Row gap={16}>
      <CountdownRing fraction={1} />
      <CountdownRing fraction={42 / 60} />
      <CountdownRing fraction={10 / 60} />
      <CountdownRing fraction={0} />
    </Row>
  );
}

export default defineSection({ title: 'CountdownRing', file: 'src/components/CountdownRing.tsx', status: 'built', order: 60.2, Component: CountdownRingSection });
