import { Wordmark } from '@/components';

import { defineSection } from '../types';

function WordmarkSection() {
  return <Wordmark />;
}

export default defineSection({ title: 'Wordmark', file: 'src/components/Wordmark.tsx', status: 'built', order: 14, Component: WordmarkSection });
