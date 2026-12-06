import { View } from 'react-native';

import { monsterScenes, type MonsterSceneName } from '@/assets/monsters';
import { Figure, Text } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function FigureSection() {
  return (
    <View style={{ gap: 24 }}>
      <Sample label="peek, 210 (Sign in)">
        <Figure scene="peek" height={210} />
      </Sample>
      <Sample label="Every scene at 96">
        <Row gap={16} align="flex-end">
          {(Object.keys(monsterScenes) as MonsterSceneName[]).map((s) => (
            <View key={s} style={{ alignItems: 'center', gap: 4 }}>
              <Figure scene={s} height={96} />
              <Text variant="caption" color="onSurfaceVariant">
                {s}
              </Text>
            </View>
          ))}
        </Row>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Figure', file: 'src/components/Figure.tsx', status: 'built', order: 12, Component: FigureSection });
