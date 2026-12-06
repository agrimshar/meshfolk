import { Dot } from '@/components';

import { defineSection } from '../types';

function DotSection() {
  return <Dot accessibilityLabel="New" />;
}

export default defineSection({ title: 'Dot', file: 'src/components/Dot.tsx', status: 'built', order: 14.2, Component: DotSection });
