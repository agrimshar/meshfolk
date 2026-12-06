import { View } from 'react-native';

import { Viewfinder } from '@/components';
import { ThemeProvider, useTheme } from '@/theme';

import { defineSection } from '../types';

function Ground() {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.colors.cameraGround, padding: 24, alignItems: 'center', borderRadius: theme.radius.md }}>
      <Viewfinder />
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
