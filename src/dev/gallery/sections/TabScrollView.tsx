import { ListRow, TabScrollView } from '@/components';

import { defineSection } from '../types';
import { Frame } from '../ui';

const noop = () => {};
const people = ['Sam', 'Priya', 'Dev', 'Noor', 'Kai', 'Mae', 'Ana', 'Leo', 'Jia', 'Theo'];

function TabScrollViewSection() {
  return (
    // As tall as a small phone, so the bar's room is the size it has there.
    <Frame height={420}>
      <TabScrollView>
        {people.map((name) => (
          <ListRow key={name} label={name} chevron onPress={noop} />
        ))}
      </TabScrollView>
    </Frame>
  );
}

export default defineSection({ title: 'TabScrollView', file: 'src/components/TabScrollView.tsx', status: 'built', order: 34, Component: TabScrollViewSection });
