import { StyleSheet, View } from 'react-native';

import { Figure, Glass, Text } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Frame } from '../ui';

function GlassSection() {
  const theme = useTheme();
  return (
    <Frame height={240}>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Figure scene="confetti" height={220} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center', padding: theme.space[4], gap: theme.space[4] }}>
        <Glass radius={theme.radius.pill} style={{ height: 56, justifyContent: 'center', paddingHorizontal: theme.space[4] }}>
          <Text variant="body">Glass regular (controls)</Text>
        </Glass>
        <Glass strength="strong" float radius={theme.radius.md} style={{ padding: theme.space[4] }}>
          <Text variant="body">Glass strong + float (popups, the tour card)</Text>
        </Glass>
      </View>
    </Frame>
  );
}

export default defineSection({ title: 'Glass', file: 'src/components/Glass.tsx', status: 'built', order: 15, Component: GlassSection });
