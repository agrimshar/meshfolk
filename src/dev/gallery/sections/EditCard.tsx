import { EditCard } from '@/components';

import { defineSection } from '../types';

function EditCardSection() {
  return <EditCard text="Help with data pipelines, and honest feedback on hackathon projects." onPress={() => {}} />;
}

export default defineSection({ title: 'EditCard', file: 'src/components/EditCard.tsx', status: 'built', order: 48, Component: EditCardSection });
