import { useState } from 'react';
import { View } from 'react-native';

import { SearchBar } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function SearchBarSection() {
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Network">
        <SearchBar
          value={q}
          onChangeText={setQ}
          placeholder="What do you need help with?"
          accessibilityLabel="Search your network"
          myFace={0}
          onPressAvatar={() => {}}
          onClear={() => setQ('')}
        />
      </Sample>
      <Sample label="All people">
        <SearchBar value={name} onChangeText={setName} placeholder="Find by name" accessibilityLabel="Find someone by name" />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'SearchBar', file: 'src/components/SearchBar.tsx', status: 'built', order: 36, Component: SearchBarSection });
