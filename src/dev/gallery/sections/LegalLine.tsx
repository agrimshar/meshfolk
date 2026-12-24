import { LegalLine } from '@/components';

import { defineSection } from '../types';

function LegalLineSection() {
  return <LegalLine links={[{ label: 'Terms', onPress: () => {} }, { label: 'Privacy Policy', onPress: () => {} }]} />;
}

export default defineSection({ title: 'LegalLine', file: 'src/components/LegalLine.tsx', status: 'built', order: 25, Component: LegalLineSection });
