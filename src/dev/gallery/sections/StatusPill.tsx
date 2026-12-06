import { StatusPill } from '@/components';

import { defineSection } from '../types';
import { Row } from '../ui';

function StatusPillSection() {
  return (
    <Row gap={8}>
      <StatusPill status="waiting" />
      <StatusPill status="accepted" />
      <StatusPill status="closed" />
    </Row>
  );
}

export default defineSection({ title: 'StatusPill', file: 'src/components/StatusPill.tsx', status: 'built', order: 41, Component: StatusPillSection });
