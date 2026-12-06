import { MeshfolkMark } from '@/components';

import { defineSection } from '../types';

function MeshfolkMarkSection() {
  return <MeshfolkMark size={26} color="onSurface" />;
}

export default defineSection({ title: 'MeshfolkMark', file: 'src/components/MeshfolkMark.tsx', status: 'built', order: 14.1, Component: MeshfolkMarkSection });
