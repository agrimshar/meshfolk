import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, AvatarGrid, WearGrid, type AvatarSize } from '@/components';
import { lookOf, MONSTERS, THINGS, thingWords } from '@/lib/look';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

/** Small, all eight on one line, and large, four and four. */
const sizes: { size: AvatarSize; across?: number }[] = [{ size: 'xs' }, { size: 'chain', across: 310 }];

function WearGridSection() {
  const [look, setLook] = useState(lookOf(3, 2));
  return (
    <View style={{ gap: 24 }}>
      <AvatarGrid value={look} onChange={setLook} accessibilityLabel="Monster" />
      <WearGrid value={look} onChange={setLook} accessibilityLabel="Something to wear" />
      {/* Every pair, to judge a drawing on all eight heads: tests/e2e/looks.mjs takes the picture. */}
      <View testID="every-look" style={{ gap: 24 }}>
        {Array.from({ length: THINGS }, (_, thing) => (
          <Sample key={thing} label={thingWords(thing)}>
            {sizes.map(({ size, across }) => (
              <View key={size} style={{ width: across, paddingBottom: 12 }}>
                <Row>
                  {Array.from({ length: MONSTERS }, (__, monster) => (
                    <Avatar key={monster} face={lookOf(monster, thing)} size={size} />
                  ))}
                </Row>
              </View>
            ))}
          </Sample>
        ))}
      </View>
    </View>
  );
}

export default defineSection({ title: 'WearGrid', file: 'src/components/WearGrid.tsx', status: 'built', order: 17.3, Component: WearGridSection });
