import { useState } from 'react';

import { AvatarGrid } from '@/components';

import { defineSection } from '../types';

function AvatarGridSection() {
  const [face, setFace] = useState(0);
  return <AvatarGrid value={face} onChange={setFace} />;
}

export default defineSection({ title: 'AvatarGrid', file: 'src/components/AvatarGrid.tsx', status: 'built', order: 17.2, Component: AvatarGridSection });
