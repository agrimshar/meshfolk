import { TabScrollView, Text } from '@/components';

import { defineSection } from '../types';
import { Frame } from '../ui';

const people = ['Sam', 'Priya', 'Dev', 'Noor', 'Kai', 'Mae'];

function TabScrollViewSection() {
  return (
    <Frame height={320}>
      <TabScrollView>
        {people.map((name, i) => (
          <Text key={name} variant="body" style={{ paddingVertical: 24 }}>
            {i + 1}. {name}
          </Text>
        ))}
      </TabScrollView>
    </Frame>
  );
}

export default defineSection({ title: 'TabScrollView', file: 'src/components/TabScrollView.tsx', status: 'built', order: 34, Component: TabScrollViewSection });
