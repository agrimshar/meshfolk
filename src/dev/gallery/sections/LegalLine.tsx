import { LegalLine } from '@/components';

import { defineSection } from '../types';

function LegalLineSection() {
  return <LegalLine onTerms={() => {}} onPrivacy={() => {}} />;
}

export default defineSection({ title: 'LegalLine', file: 'src/components/LegalLine.tsx', status: 'built', order: 25, Component: LegalLineSection });
