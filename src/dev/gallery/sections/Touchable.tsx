import { useState } from 'react';
import { View } from 'react-native';

import { Icon, icons, Text, Touchable } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const kinds = ['filled', 'quiet', 'row'] as const;

function TouchableSection() {
  const { colors, radius, space } = useTheme();
  const [presses, setPresses] = useState(0);
  const press = () => setPresses((n) => n + 1);
  return (
    <View style={{ gap: 20 }}>
      <Sample label="feedback: filled, quiet, row (press and hold each)">
        <View style={{ gap: space[2] }}>
          {kinds.map((kind) => (
            <Touchable
              key={kind}
              feedback={kind}
              onPress={press}
              accessibilityLabel={kind}
              style={{
                minHeight: 48,
                justifyContent: 'center',
                borderRadius: radius.md,
                paddingHorizontal: kind === 'filled' ? space[4] : 0,
                backgroundColor: kind === 'filled' ? colors.primaryContainer : undefined,
              }}
            >
              <Text variant="label">{kind}</Text>
            </Touchable>
          ))}
        </View>
      </Sample>
      <Sample label="a 24px icon and a 20px line of text, each with a 48px target (dashed)">
        <Row gap={32}>
          <Around>
            <Touchable feedback="quiet" onPress={press} accessibilityLabel="Small icon">
              <Icon icon={icons.more} />
            </Touchable>
          </Around>
          <Around>
            <Touchable feedback="quiet" onPress={press} accessibilityLabel="Undo">
              <Text variant="label">Undo</Text>
            </Touchable>
          </Around>
          <Text variant="caption" color="onSurfaceVariant" tabular>
            {`Pressed ${presses} times`}
          </Text>
        </Row>
      </Sample>
    </View>
  );
}

/** A dashed 48px square, to show how far the target reaches. */
function Around({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', inset: 0, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.controlOutline }}
      />
      {children}
    </View>
  );
}

export default defineSection({ title: 'Touchable', file: 'src/components/Touchable.tsx', status: 'built', order: 19, Component: TouchableSection });
