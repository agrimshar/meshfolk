import { NoteBlock } from '@/components';

import { defineSection } from '../types';

function NoteBlockSection() {
  return <NoteBlock by="Sam's note" text="Agrim is sharp and easy to work with. Worth twenty minutes." />;
}

export default defineSection({ title: 'NoteBlock', file: 'src/components/NoteBlock.tsx', status: 'built', order: 46, Component: NoteBlockSection });
