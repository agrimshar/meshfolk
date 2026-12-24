import { useState } from 'react';
import { View } from 'react-native';

import { Button, TieScene } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

const you = { face: 0, name: 'You' };
const priya = { face: 2, name: 'Priya' };

function TieSceneSection() {
  const [round, setRound] = useState(0);
  return (
    <View style={{ gap: 24, alignItems: 'stretch' }}>
      <Sample label="once, as it happens">
        <TieScene key={round} people={[you, priya]} them={1} seed="agrim priya" />
        <Button label="Again" size="sm" variant="tonal" onPress={() => setRound(round + 1)} />
      </Sample>
      <Sample label="the same pair on the other phone">
        <TieScene still people={[{ face: 0, name: 'Agrim' }, { face: 2, name: 'You' }]} them={0} seed="agrim priya" />
      </Sample>
      <Sample label="other pairs, other knots">
        <TieScene still people={[{ face: 5, name: 'Bartholomew-Alexander' }, you]} them={0} seed="b" />
        <TieScene still people={[you, { face: 6, name: 'Jun' }]} them={1} seed="cd" />
        <TieScene still people={[you, { face: 3, name: 'Kit' }]} them={1} seed="efg" />
      </Sample>
      <Sample label="sm: over the camera, and in a small window">
        <TieScene still size="sm" people={[you, priya]} them={1} seed="agrim priya" />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'TieScene', file: 'src/components/TieScene.tsx', status: 'built', order: 17.3, Component: TieSceneSection });
