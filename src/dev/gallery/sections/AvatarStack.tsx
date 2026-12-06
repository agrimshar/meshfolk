import { AvatarStack } from '@/components';

import { defineSection } from '../types';

function AvatarStackSection() {
  return <AvatarStack faces={[2, 1]} />;
}

export default defineSection({ title: 'AvatarStack', file: 'src/components/AvatarStack.tsx', status: 'built', order: 17, Component: AvatarStackSection });
