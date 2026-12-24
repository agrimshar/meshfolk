import { useState } from 'react';

import { AvatarGrid } from '@/components';

import { defineSection } from '../types';

function AvatarGridSection() {
  const [look, setLook] = useState(0);
  return <AvatarGrid value={look} onChange={setLook} accessibilityLabel="Monster" />;
}

export default defineSection({ title: 'AvatarGrid', file: 'src/components/AvatarGrid.tsx', status: 'built', order: 17.2, Component: AvatarGridSection });
