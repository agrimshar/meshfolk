import { View } from 'react-native';

import { Skeleton, SkeletonCard, SkeletonLine, SkeletonProfile, SkeletonRow } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

function SkeletonSection() {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="Lines, one per text style">
        <Skeleton label="Loading">
          <SkeletonLine variant="screenTitle" width="52%" />
          <SkeletonLine />
          <SkeletonLine width="80%" />
          <SkeletonLine variant="caption" width="34%" />
        </Skeleton>
      </Sample>
      <Sample label="Rows">
        <Skeleton label="Loading your people">
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      </Sample>
      <Sample label="Card">
        <Skeleton label="Loading">
          <SkeletonCard />
        </Skeleton>
      </Sample>
      <Sample label="A person's page">
        <Skeleton label="Loading">
          <SkeletonProfile />
        </Skeleton>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Skeleton', file: 'src/components/Skeleton.tsx', status: 'built', order: 45, Component: SkeletonSection });
