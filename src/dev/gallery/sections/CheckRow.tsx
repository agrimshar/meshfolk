import { CheckRow } from '@/components';

import { defineSection } from '../types';

function CheckRowSection() {
  return <CheckRow label="Also block Sam" checked onToggle={() => {}} />;
}

export default defineSection({ title: 'CheckRow', file: 'src/components/CheckRow.tsx', status: 'built', order: 44.1, Component: CheckRowSection });
