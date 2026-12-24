import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Text } from '@/components';
import { useFontScale, useTheme, type TextVariant } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

const words: Partial<Record<TextVariant, string>> = {
  stat: '12 people met',
  hero: 'Meet people in person.',
  screenTitle: 'Your network',
  popupTitle: 'Ask Sam for help?',
  sectionHead: 'Waiting for you',
};
const ladder: TextVariant[] = ['stat', 'hero', 'screenTitle', 'popupTitle', 'sectionHead', 'heading', 'body', 'bodyStrong', 'label', 'bodySmall', 'emptyBody', 'menuSub', 'caption', 'captionStrong', 'tabLabel', 'bloomName', 'chainMark'];
const older: TextVariant[] = ['numeral', 'display', 'title', 'profileName', 'wordmark'];

/** Counts down once a second, plain and tabular: the words after the tabular one stay still. */
function Ticking() {
  const theme = useTheme();
  const [left, setLeft] = useState(121);
  useEffect(() => {
    const id = setInterval(() => setLeft((s) => (s > 100 ? s - 1 : 121)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <View style={{ gap: theme.space[1] }}>
      <Text variant="sectionHead">{`${left} seconds, plain`}</Text>
      <Text variant="sectionHead" tabular>{`${left} seconds, tabular`}</Text>
    </View>
  );
}

function TextSection() {
  const theme = useTheme();
  const scale = useFontScale();
  return (
    <View style={{ gap: theme.space[8] }}>
      <Sample label={`The ladder, at ${Math.round(scale * 100)}% text size. Each name with its size and the cap it grows to`} style={{ gap: theme.space[4] }}>
        {ladder.map((v) => (
          <View key={v}>
            <Text variant={v}>{words[v] ?? 'Who knows fundraising?'}</Text>
            <Text variant="caption" color="onSurfaceVariant" tabular>
              {`${v}, ${theme.type[v].fontSize}/${theme.type[v].lineHeight}, up to ${theme.fontScaleCaps[v] * 100}%`}
            </Text>
          </View>
        ))}
      </Sample>
      <Sample label="tabular: digits of one width">
        <Ticking />
      </Sample>
      <Sample label="Older names, a step of the ladder each" style={{ gap: theme.space[2] }}>
        {older.map((v) => (
          <Text key={v} variant={v}>
            {v}
          </Text>
        ))}
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Text', file: 'src/components/Text.tsx', status: 'built', order: 10, Component: TextSection });
