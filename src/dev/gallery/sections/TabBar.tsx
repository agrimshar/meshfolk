import { useState } from 'react';
import { View } from 'react-native';

import { TabBar, TabBarItem, type TabName } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function TabBarSection() {
  const [tab, setTab] = useState<TabName>('meet');
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Tap a tab to see the glide. Inbox has the new dot.">
        <View style={{ height: 96, justifyContent: 'flex-end' }}>
          <TabBar>
            {(['network', 'meet', 'inbox'] as const).map((t) => (
              <TabBarItem key={t} tab={t} isFocused={tab === t} dot={t === 'inbox'} onPress={() => setTab(t)} />
            ))}
          </TabBar>
        </View>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'TabBar', file: 'src/components/TabBar.tsx', status: 'built', order: 72, Component: TabBarSection });
