import { Tip } from '@/components';

import { defineSection } from '../types';

function TipSection() {
  return (
    <Tip
      title="These are your people"
      body="Only people you met in person appear here. Tap one to message them."
      step="1 of 3"
      onGotIt={() => {}}
      onSkipAll={() => {}}
    />
  );
}

export default defineSection({ title: 'Tip', file: 'src/components/Tip.tsx', status: 'built', order: 73, Component: TipSection });
