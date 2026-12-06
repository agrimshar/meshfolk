import { View } from 'react-native';

import { icons, NoteCard } from '@/components';

import { defineSection } from '../types';

function NoteCardSection() {
  return (
    <View style={{ gap: 12 }}>
      <NoteCard icon={icons.introduce} title="Sam can introduce you" sub="Say what you need. Sam picks the right person." />
      <NoteCard
        icon={icons.notConnected}
        title="Not connected yet"
        sub="You were introduced, not met. Scan each other's code in person to connect fully."
      />
      <NoteCard
        outlined
        icon={icons.notConnected}
        title="Not connected yet"
        sub="You were introduced, not met. Scan each other's code in person to connect fully."
      />
    </View>
  );
}

export default defineSection({ title: 'NoteCard', file: 'src/components/NoteCard.tsx', status: 'built', order: 47, Component: NoteCardSection });
