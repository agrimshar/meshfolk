import { useState } from 'react';

import { MonthGrid } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function MonthGridSection() {
  const [day, setDay] = useState<string | null>('2026-11-12');
  return (
    <Sample label="The month of Take a break, some days out of reach">
      <MonthGrid value={day} onChange={setDay} today="2026-11-20" min="2026-10-05" max="2026-12-10" locale="en-US" />
    </Sample>
  );
}

export default defineSection({ title: 'MonthGrid', file: 'src/components/MonthGrid.tsx', status: 'built', order: 26, Component: MonthGridSection });
