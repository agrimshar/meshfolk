import { useState } from 'react';
import { View } from 'react-native';

import { Button, JoinedFaces } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const sam = { face: 1, name: 'Sam' };
const agrim = { face: 0, name: 'Agrim' };

function JoinedFacesSection() {
  const [round, setRound] = useState(0);
  return (
    <View style={{ gap: 20, alignItems: 'flex-start' }}>
      <Sample label="lg, with names">
        <JoinedFaces first={sam} second={agrim} seed="a" names />
      </Sample>
      <Sample label="a long name wraps under its own face">
        <JoinedFaces first={{ face: 4, name: 'Maximiliane Theodora' }} second={agrim} seed="b" names />
      </Sample>
      <Sample label="md">
        <JoinedFaces first={sam} second={agrim} seed="c" size="md" />
      </Sample>
      <Sample label="draw: once, from the first face to the second">
        <JoinedFaces key={round} first={sam} second={agrim} seed="d" draw />
        <Button label="Again" size="sm" variant="tonal" onPress={() => setRound(round + 1)} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'JoinedFaces', file: 'src/components/JoinedFaces.tsx', status: 'built', order: 17.2, Component: JoinedFacesSection });
