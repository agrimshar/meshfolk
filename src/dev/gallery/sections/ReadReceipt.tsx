import { ReadReceipt } from '@/components';

import { defineSection } from '../types';

function ReadReceiptSection() {
  return <ReadReceipt text="Read 12:41" />;
}

export default defineSection({ title: 'ReadReceipt', file: 'src/components/ReadReceipt.tsx', status: 'built', order: 50.1, Component: ReadReceiptSection });
