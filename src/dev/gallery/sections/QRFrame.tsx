import { QRFrame } from '@/components';
import { connectUrl } from '@/lib/links';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function QRFrameSection() {
  const theme = useTheme();
  return (
    <Row gap={24} align="flex-start">
      <Sample label="As drawn: 240px">
        <QRFrame link={connectUrl('sample-token-for-the-gallery')} secondsLeft={42} />
      </Sample>
      <Sample label={`size ${theme.layout.meetCodeMin}: Meet's smallest, on a short window`}>
        <QRFrame link={connectUrl('sample-token-for-the-gallery')} secondsLeft={42} size={theme.layout.meetCodeMin} />
      </Sample>
    </Row>
  );
}

export default defineSection({ title: 'QRFrame', file: 'src/components/QRFrame.tsx', status: 'built', order: 60, Component: QRFrameSection });
