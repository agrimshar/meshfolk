import { useState } from 'react';
import { View } from 'react-native';

import { Button, Viewfinder } from '@/components';
import { ThemeProvider, useTheme } from '@/theme';

import { defineSection } from '../types';

const WIDTH = 300;
const HEIGHT = 380;
const HOLE = { x: 22, y: 62, side: 256 };

function Ground() {
  const theme = useTheme();
  const [read, setRead] = useState(false);
  return (
    <View style={{ alignItems: 'center', gap: theme.space[4] }}>
      <View style={{ width: WIDTH, height: HEIGHT, backgroundColor: theme.colors.cameraGround, borderRadius: theme.radius.md, overflow: 'hidden' }}>
        <Viewfinder width={WIDTH} height={HEIGHT} hole={HOLE} read={read} />
      </View>
      <Button label={read ? 'Show waiting' : 'Show read'} variant="tonal" size="sm" onPress={() => setRead((r) => !r)} />
    </View>
  );
}

function ViewfinderSection() {
  return (
    <ThemeProvider scheme="dark">
      <Ground />
    </ThemeProvider>
  );
}

export default defineSection({ title: 'Viewfinder', file: 'src/components/Viewfinder.tsx', status: 'built', order: 61, Component: ViewfinderSection });
