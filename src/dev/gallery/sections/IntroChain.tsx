import { IntroChain } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function IntroChainSection() {
  return (
    <Sample label="64px faces; 48px under 360 wide, so the chain clears a popup's close button (narrow the window to 320)">
      <IntroChain myFace={0} mutualFace={1} mutualName="Sam" />
    </Sample>
  );
}

export default defineSection({ title: 'IntroChain', file: 'src/components/IntroChain.tsx', status: 'built', order: 17.1, Component: IntroChainSection });
