import { TypingDots } from '@/components';

import { defineSection } from '../types';

function TypingDotsSection() {
  return <TypingDots name="Sam" />;
}

export default defineSection({ title: 'TypingDots', file: 'src/components/TypingDots.tsx', status: 'built', order: 50.2, Component: TypingDotsSection });
