import { useState } from 'react';
import { View } from 'react-native';

import { SearchBar } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};
const LONG_ASK = 'Someone who knows fundraising for a seed round and can introduce me to angel investors in Berlin';

function SearchBarSection() {
  const [q, setQ] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(LONG_ASK);
  const [name, setName] = useState('');
  return (
    <View style={{ gap: 20 }}>
      <Sample label="Network: tap to open, Cancel closes">
        <SearchBar
          value={q}
          onChangeText={setQ}
          placeholder="Ask for help…"
          accessibilityLabel="Search your network"
          myFace={0}
          onPressAvatar={noop}
          ask={{
            expanded,
            onFocus: () => setExpanded(true),
            onCancel: () => {
              setQ('');
              setExpanded(false);
            },
            cancelLabel: 'Cancel',
          }}
        />
      </Sample>
      <Sample label="Network: closed, without a yes to AI (no sparkle)">
        <SearchBar
          value=""
          onChangeText={noop}
          placeholder="Ask for help…"
          accessibilityLabel="Search your network, AI off"
          ask={{ expanded: false, onFocus: noop, onCancel: noop, cancelLabel: 'Cancel', ai: false }}
        />
      </Sample>
      <Sample label="Network: open, a long ask (3 lines, then it scrolls)">
        <SearchBar
          value={long}
          onChangeText={setLong}
          placeholder="Ask for help…"
          accessibilityLabel="Search your network"
          myFace={0}
          ask={{ expanded: true, onFocus: noop, onCancel: () => setLong(LONG_ASK), cancelLabel: 'Cancel' }}
        />
      </Sample>
      <Sample label="All people">
        <SearchBar value={name} onChangeText={setName} placeholder="Find by name" accessibilityLabel="Find someone by name" />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'SearchBar', file: 'src/components/SearchBar.tsx', status: 'built', order: 36, Component: SearchBarSection });
