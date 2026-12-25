import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Button, Text } from '@/components';
import { moveTiming, useListMotion, useReducedMotion, useTheme } from '@/theme';

import { defineSection } from '../types';
import { Row, Sample } from '../ui';

const people = ['Sam', 'Priya', 'Kai', 'Noor'];

/** listIn, listOut, reflow: useListMotion on keyed rows. */
function List() {
  const { colors, radius, space } = useTheme();
  const motion = useListMotion();
  const [rows, setRows] = useState([0, 1, 2]);
  return (
    <View style={{ gap: space[3], minHeight: 260 }}>
      <Row>
        <Button size="sm" variant="tonal" label="Add on top" onPress={() => setRows((r) => [Math.max(-1, ...r) + 1, ...r])} />
        <Button size="sm" variant="outline" label="Remove first" onPress={() => setRows((r) => r.slice(1))} />
      </Row>
      <LayoutAnimationConfig skipEntering>
        {rows.map((id) => (
          <Animated.View key={id} {...motion} style={{ padding: space[4], borderRadius: radius.md, backgroundColor: colors.surfaceContainer }}>
            <Text>{people[id % people.length]}</Text>
          </Animated.View>
        ))}
      </LayoutAnimationConfig>
    </View>
  );
}

/** progress: the fill moves to its new width; with Reduce Motion it is there at once and fades in. */
function Progress() {
  const { colors, radius, space } = useTheme();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(1);
  const filled = useSharedValue(step / 4);
  const seen = useSharedValue(1);
  useEffect(() => {
    if (reduced) {
      filled.set(step / 4);
      seen.set(0);
      seen.set(withTiming(1, moveTiming('progress', true)));
    } else filled.set(withTiming(step / 4, moveTiming('progress', false)));
  }, [step, reduced, filled, seen]);
  const fill = useAnimatedStyle(() => ({ width: `${filled.get() * 100}%`, opacity: seen.get() }));
  return (
    <View style={{ gap: space[3] }}>
      <View style={{ height: space[2], borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.fillOnGround }}>
        <Animated.View style={[{ height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent }, fill]} />
      </View>
      <Button size="sm" variant="tonal" label="Next step" onPress={() => setStep((s) => (s % 4) + 1)} />
    </View>
  );
}

function MotionSection() {
  const reduced = useReducedMotion();
  const { space } = useTheme();
  return (
    <View style={{ gap: space[8] }}>
      <Text variant="label">{reduced ? 'Reduce Motion is on: every move is a short fade' : 'Reduce Motion is off'}</Text>
      <Sample label="listIn 200, listOut 160, reflow 240">
        <List />
      </Sample>
      <Sample label="progress 480">
        <Progress />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Motion', file: 'src/theme/motion.ts', status: 'built', order: 6, Component: MotionSection });
