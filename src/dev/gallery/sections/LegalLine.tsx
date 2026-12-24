import { LegalLine } from '@/components';

import { defineSection } from '../types';

const noop = () => {};

function LegalLineSection() {
  return <LegalLine links={[{ label: 'Terms', onPress: noop }, { label: 'Community rules', onPress: noop }, { label: 'Privacy Policy', onPress: noop }]} />;
}

export default defineSection({ title: 'LegalLine', file: 'src/components/LegalLine.tsx', status: 'built', order: 25, Component: LegalLineSection });
