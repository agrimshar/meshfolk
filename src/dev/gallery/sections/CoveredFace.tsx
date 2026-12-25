import { useState } from 'react';
import { View } from 'react-native';

import { Button, CoveredFace, flapRise, JoinedFaces } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

function CoveredFaceSection() {
  const [round, setRound] = useState(0);
  return (
    <View style={{ gap: 20, alignItems: 'flex-start' }}>
      <Sample label="md, lg, hero">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <CoveredFace size="md" />
          <CoveredFace />
          <CoveredFace size="hero" />
        </View>
      </Sample>
      <Sample label="in a pair, still covered">
        <JoinedFaces first={{ face: 1, name: 'Sam' }} second={{ face: null, name: '' }} seed="a" />
      </Sample>
      <Sample label="uncover: the thread arrives, then the flap lifts">
        <View style={{ marginTop: flapRise('lg') }}>
          <JoinedFaces key={round} first={{ face: 0, name: 'You' }} second={{ face: 2, name: 'Priya' }} seed="b" names draw uncover />
        </View>
        <Button label="Again" size="sm" variant="tonal" onPress={() => setRound(round + 1)} />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'CoveredFace', file: 'src/components/CoveredFace.tsx', status: 'built', order: 17.25, Component: CoveredFaceSection });
