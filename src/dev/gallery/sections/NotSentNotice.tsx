import { NotSentNotice } from '@/components';

import { defineSection } from '../types';

function NotSentNoticeSection() {
  return <NotSentNotice onRetry={() => {}} />;
}

export default defineSection({ title: 'NotSentNotice', file: 'src/components/NotSentNotice.tsx', status: 'built', order: 50.4, Component: NotSentNoticeSection });
