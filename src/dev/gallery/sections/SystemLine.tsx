import { SystemLine } from '@/components';

import { defineSection } from '../types';

function SystemLineSection() {
  return <SystemLine text="Sam introduced you. Everyone here can see this chat." />;
}

export default defineSection({ title: 'SystemLine', file: 'src/components/SystemLine.tsx', status: 'built', order: 50.3, Component: SystemLineSection });
