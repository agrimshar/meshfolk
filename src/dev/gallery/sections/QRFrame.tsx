import { QRFrame } from '@/components';
import { connectUrl } from '@/lib/links';

import { defineSection } from '../types';

function QRFrameSection() {
  return <QRFrame link={connectUrl('sample-token-for-the-gallery')} secondsLeft={42} />;
}

export default defineSection({ title: 'QRFrame', file: 'src/components/QRFrame.tsx', status: 'built', order: 60, Component: QRFrameSection });
