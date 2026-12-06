import { View } from 'react-native';

import { Avatar, avatarSizes, type AvatarSize } from '@/components';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

function AvatarSection() {
  return (
    <View style={{ gap: 24 }}>
      <Sample label="Faces 0 to 7, md">
        <Row>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((f) => (
            <Avatar key={f} face={f} accessibilityLabel={`Monster ${f + 1}`} />
          ))}
        </Row>
      </Sample>
      <Sample label="Sizes: by, xs, sm, md, chain, lg, me, xl">
        <Row align="flex-end">
          {(Object.keys(avatarSizes) as AvatarSize[]).map((s) => (
            <Avatar key={s} face={1} size={s} />
          ))}
        </Row>
      </Sample>
      <Sample label="Weak tie (md, xl), selected (chain)">
        <Row gap={24}>
          <Avatar face={2} weakTie />
          <Avatar face={2} size="xl" weakTie />
          <Avatar face={0} size="chain" selected />
        </Row>
      </Sample>
      <Sample label="Halos: stack, bloom, me">
        <Row gap={24}>
          <Avatar face={3} size="sm" halo="stack" />
          <Avatar face={4} halo="bloom" />
          <Avatar face={0} size="me" halo="me" />
        </Row>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Avatar', file: 'src/components/Avatar.tsx', status: 'built', order: 13, Component: AvatarSection });
