import { IntroChain } from '@/components';

import { defineSection } from '../types';

function IntroChainSection() {
  return <IntroChain myFace={0} mutualFace={1} mutualName="Sam" />;
}

export default defineSection({ title: 'IntroChain', file: 'src/components/IntroChain.tsx', status: 'built', order: 17.1, Component: IntroChainSection });
