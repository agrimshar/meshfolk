import { IconCaption, icons } from '@/components';

import { defineSection } from '../types';

function IconCaptionSection() {
  return <IconCaption icon={icons.private} text="Names stay private. Your connection picks who to introduce." />;
}

export default defineSection({ title: 'IconCaption', file: 'src/components/IconCaption.tsx', status: 'built', order: 39, Component: IconCaptionSection });
