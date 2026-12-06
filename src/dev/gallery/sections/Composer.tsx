import { useState } from 'react';
import { View } from 'react-native';

import { Composer, Text } from '@/components';

import { defineSection } from '../types';
import { Frame } from '../ui';

function ComposerSection() {
  const [text, setText] = useState('Hi Priya, great to meet you!');
  const [heights, setHeights] = useState<number[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const [empty, setEmpty] = useState('');
  return (
    <View style={{ gap: 12 }}>
      <Frame height={120}>
        <Composer
          value={text}
          onChangeText={setText}
          onSend={(sentText) => {
            setSent((all) => [...all, sentText]);
            setText('');
          }}
          onHeightChange={(h) => setHeights((all) => [...all, h])}
        />
      </Frame>
      <Text variant="caption" color="onSurfaceVariant" testID="composer-readout">
        {`onHeightChange calls: ${heights.length ? heights.join(', ') : 'none'}. Sent: ${sent.length}.`}
      </Text>
      <Frame height={120}>
        <Composer value={empty} onChangeText={setEmpty} onSend={() => setSent((all) => [...all, 'empty'])} />
      </Frame>
    </View>
  );
}

export default defineSection({ title: 'Composer', file: 'src/components/Composer.tsx', status: 'built', order: 52, Component: ComposerSection });
