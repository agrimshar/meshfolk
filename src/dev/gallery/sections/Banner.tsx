import { Banner, icons } from '@/components';

import { defineSection } from '../types';

function BannerSection() {
  return <Banner icon={icons.offline} text="You're offline. Your answers send when you're back." />;
}

export default defineSection({ title: 'Banner', file: 'src/components/Banner.tsx', status: 'built', order: 49, Component: BannerSection });
